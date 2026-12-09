import { useEffect, useRef, useState } from 'react'
import {
  Box3,
  Color,
  DirectionalLight,
  Euler,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import HoodieFlat from './HoodieFlat.jsx'

// La felpa in 3D: modello fatto con Tripo dal video della felpa vera (public/merch/felpa.glb, alleggerito a ~60 mila triangoli).
// La texture del modello porta solo le pieghe (in grigio): il colore lo decide il sito, granata o nera.
// La stampa è quella vera, dall'SVG (public/merch/stampa.webp), appoggiata sul retro.
// Si gira col dito (solo di lato: in verticale la pagina continua a scorrere). Finché non la tocchi,
// un dito grigio va a destra e sinistra e la felpa lo segue. Fuori dallo schermo non disegna niente.
export const TINTE = { Granata: '#7a1424', Nera: '#262324' }

// dove sta la stampa sul retro, in proporzione all'altezza della felpa
const STAMPA = { centro: 0.5, altezza: 0.4, proporzione: 1024 / 1200 }
const GIRO_DITO = 0.5 // quanto gira la felpa mentre il dito fa vedere il gesto (radianti)
const PERIODO = 3.2 // secondi per un "sinistra-destra" del dito

function Finger() {
  // icona a tratto (Lucide "pointer", licenza ISC)
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M22 14a8 8 0 0 1-8 8" />
      <path d="M18 11v-1a2 2 0 0 0-2-2a2 2 0 0 0-2 2" />
      <path d="M14 10V9a2 2 0 0 0-2-2a2 2 0 0 0-2 2v1" />
      <path d="M10 9.5V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v10" />
      <path d="M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
    </svg>
  )
}

export default function Hoodie3D({ colore = 'Nera', fallbackColor }) {
  const box = useRef(null)
  const finger = useRef(null)
  const api = useRef(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    const el = box.current
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    let renderer
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
    } catch {
      setFailed(true)
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = SRGBColorSpace
    renderer.toneMapping = NeutralToneMapping // colori fedeli: il granata resta granata
    renderer.toneMappingExposure = 1.05
    const canvas = renderer.domElement
    el.prepend(canvas)

    const scene = new Scene()
    const camera = new PerspectiveCamera(28, 1, 0.01, 100)
    // luce morbida dall'alto, una principale di tre quarti e due di contorno da dietro:
    // anche la felpa nera si stacca dal fondo scuro
    scene.add(new HemisphereLight('#fff6ea', '#3a2c26', 2.2))
    const key = new DirectionalLight('#ffffff', 2.6)
    key.position.set(2, 3, 4)
    scene.add(key)
    const fill = new DirectionalLight('#ffffff', 0.9)
    fill.position.set(-3, 0.5, 3)
    scene.add(fill)
    for (const x of [-3, 3]) {
      const rim = new DirectionalLight('#ffe7c4', 2.4)
      rim.position.set(x, 1.5, -3)
      scene.add(rim)
    }

    const turn = new Group() // gira questo: felpa e stampa insieme
    scene.add(turn)
    const cloth = new MeshStandardMaterial({ color: new Color(TINTE[colore] || TINTE.Nera), roughness: 0.92, metalness: 0 })
    const target = new Color(cloth.color)

    // ---- giro col dito: solo orizzontale, con un po' di inerzia ----
    let angle = Math.PI // si parte dal retro, con la stampa
    let vel = 0
    let hint = !reduce // il dito che fa vedere il gesto, finché non la tocchi
    let hintT = 0
    let drag = null
    const onDown = (e) => {
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId, decided: false }
    }
    const onMove = (e) => {
      if (!drag || e.pointerId !== drag.id) return
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      if (!drag.decided) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
        drag.decided = true
        if (Math.abs(dy) > Math.abs(dx)) {
          drag = null // gesto verticale: è la pagina che scorre
          return
        }
        canvas.setPointerCapture?.(e.pointerId)
        if (hint) {
          hint = false
          angle = turn.rotation.y // riparte da dov'era, senza scatti
          setTouched(true)
        }
      }
      const w = el.clientWidth || 1
      const d = (dx / w) * Math.PI * 1.6
      angle += d
      vel = d
      drag.x = e.clientX
      drag.y = e.clientY
      start()
    }
    const onUp = () => {
      drag = null
      start()
    }
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onUp)

    let visible = true
    let frame = 0
    let alive = true
    let last = 0
    const size = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    const loop = (now) => {
      frame = 0
      if (!alive || !visible) return
      const dt = Math.min((now - (last || now)) / 1000, 0.05)
      last = now
      const c = cloth.color
      if (Math.abs(c.r - target.r) + Math.abs(c.g - target.g) + Math.abs(c.b - target.b) > 0.002) c.lerp(target, 0.12) // passaggio morbido tra i due colori
      else c.copy(target)
      let moving = !c.equals(target)
      if (hint) {
        hintT += dt
        const s = Math.sin((hintT / PERIODO) * Math.PI * 2)
        turn.rotation.y = angle + s * GIRO_DITO
        if (finger.current) finger.current.style.transform = `translate3d(${(s * 38).toFixed(1)}px,0,0)`
        moving = true
      } else {
        if (!drag) {
          angle += vel
          vel *= 0.92
        }
        const goal = angle
        turn.rotation.y += (goal - turn.rotation.y) * 0.35
        moving = moving || drag || Math.abs(vel) > 0.0005 || Math.abs(goal - turn.rotation.y) > 0.0005
      }
      renderer.render(scene, camera)
      if (moving) frame = requestAnimationFrame(loop)
      else last = 0
    }
    function start() {
      if (!frame && alive && visible) frame = requestAnimationFrame(loop)
    }

    const loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
    loader.load(
      '/merch/felpa.glb',
      (gltf) => {
        if (!alive) return
        const model = gltf.scene
        const meshes = []
        model.traverse((o) => {
          if (o.isMesh) {
            const map = o.material?.map
            if (map) map.colorSpace = SRGBColorSpace
            cloth.map = map || null // le pieghe del modello, in grigio
            cloth.needsUpdate = true
            o.material = cloth
            meshes.push(o)
          }
        })
        // centrata e alta 1
        let b = new Box3().setFromObject(model)
        model.scale.multiplyScalar(1 / (b.max.y - b.min.y))
        model.updateMatrixWorld(true)
        b = new Box3().setFromObject(model)
        model.position.sub(b.getCenter(new Vector3()))
        model.updateMatrixWorld(true)
        turn.add(model)
        turn.updateMatrixWorld(true)
        const bb = new Box3().setFromObject(model)

        // la stampa sul retro (il modello guarda verso +Z: il retro è verso -Z)
        new TextureLoader().load('/merch/stampa.webp', (tex) => {
          if (!alive) return
          tex.colorSpace = SRGBColorSpace
          tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
          // la stampa si calcola a felpa ferma (nel frattempo il dito può averla già fatta girare)
          const giro = turn.rotation.y
          turn.rotation.y = 0
          turn.updateMatrixWorld(true)
          const y = bb.max.y - (bb.max.y - bb.min.y) * STAMPA.centro
          const ray = new Raycaster(new Vector3(0, y, bb.min.z - 1), new Vector3(0, 0, 1))
          const hit = ray.intersectObjects(meshes, false)[0]
          if (hit) {
            const h = (bb.max.y - bb.min.y) * STAMPA.altezza
            const mat = new MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })
            const geo = new DecalGeometry(hit.object, hit.point, new Euler(0, Math.PI, 0), new Vector3(h * STAMPA.proporzione, h, 0.16))
            turn.add(new Mesh(geo, mat))
          }
          turn.rotation.y = giro
          turn.updateMatrixWorld(true)
          start()
        })

        const dist = 2.55
        camera.position.set(0, 0.02, dist)
        camera.lookAt(0, 0, 0)
        turn.rotation.y = angle
        size()
        setReady(true)
        start()
      },
      undefined,
      () => setFailed(true),
    )

    const ro = new ResizeObserver(() => {
      size()
      start()
    })
    ro.observe(el)
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      last = 0
      start()
    })
    io.observe(el)
    const onVis = () => {
      visible = !document.hidden
      last = 0
      start()
    }
    document.addEventListener('visibilitychange', onVis)

    api.current = {
      setColore: (c) => {
        target.set(TINTE[c] || TINTE.Nera)
        start()
      },
    }

    return () => {
      alive = false
      cancelAnimationFrame(frame)
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      renderer.dispose()
      canvas.remove()
    }
    // il visore si crea una volta sola; il colore cambia con api.setColore
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    api.current?.setColore(colore)
  }, [colore])

  if (failed) return <HoodieFlat color={fallbackColor} />
  return (
    <div ref={box} className={`mc-3d${ready ? ' is-ready' : ''}`}>
      {!ready && <HoodieFlat color={fallbackColor} />}
      {ready && (
        <div className={`mc-finger${touched ? ' is-gone' : ''}`} aria-hidden="true">
          <span className="mc-finger__track" />
          <span ref={finger} className="mc-finger__hand">
            <Finger />
          </span>
        </div>
      )}
    </div>
  )
}
