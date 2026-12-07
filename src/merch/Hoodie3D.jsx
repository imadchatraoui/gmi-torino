import { useEffect, useRef, useState } from 'react'
import {
  ACESFilmicToneMapping,
  Box3,
  Color,
  DirectionalLight,
  Euler,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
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
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

// La felpa in 3D (modello generato con Tripo dalla foto, public/merch/felpa.glb).
// Il colore lo decide il sito (granata o nera); la stampa è quella vera, dall'SVG, applicata sul retro.
// Si gira col dito; da sola ruota piano. Fuori dallo schermo non disegna niente (batteria).
export const TINTE = { Granata: '#6a1424', Nera: '#151314' }

// dove sta la stampa sul retro, in proporzione all'altezza della felpa (misurata sulle foto)
const STAMPA = { centro: 0.47, altezza: 0.42, proporzione: 1024 / 1200 }

export default function Hoodie3D({ colore = 'Nera', onReady }) {
  const box = useRef(null)
  const api = useRef(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const el = box.current
    let renderer
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
    } catch {
      setFailed(true)
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = SRGBColorSpace
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    el.appendChild(renderer.domElement)

    const scene = new Scene()
    const camera = new PerspectiveCamera(30, 1, 0.01, 100)
    scene.add(new HemisphereLight('#fff8ee', '#3a2a24', 1.6))
    const key = new DirectionalLight('#ffffff', 2.2)
    key.position.set(2.5, 3, 4)
    scene.add(key)
    const rim = new DirectionalLight('#ffe9c8', 1.4)
    rim.position.set(-3, 2, -3)
    scene.add(rim)
    const fill = new DirectionalLight('#ffffff', 0.6)
    fill.position.set(-3, 0.5, 3)
    scene.add(fill)

    // tessuto: opaco, niente riflessi da plastica
    const cloth = new MeshStandardMaterial({ color: new Color(TINTE[colore] || TINTE.Nera), roughness: 0.92, metalness: 0 })
    const target = new Color(cloth.color)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableZoom = false
    controls.enablePan = false
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.rotateSpeed = 0.7
    controls.minPolarAngle = Math.PI / 2 - 0.35
    controls.maxPolarAngle = Math.PI / 2 + 0.2
    controls.autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches
    controls.autoRotateSpeed = 1.1
    controls.addEventListener('start', () => (controls.autoRotate = false))

    let visible = true
    let frame = 0
    let alive = true
    const size = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    const loop = () => {
      frame = 0
      if (!alive || !visible) return
      cloth.color.lerp(target, 0.12) // passaggio morbido tra i due colori
      controls.update()
      renderer.render(scene, camera)
      frame = requestAnimationFrame(loop)
    }
    const start = () => {
      if (!frame && alive && visible) frame = requestAnimationFrame(loop)
    }

    new GLTFLoader().load(
      '/merch/felpa.glb',
      (gltf) => {
        if (!alive) return
        const model = gltf.scene
        const meshes = []
        model.traverse((o) => {
          if (o.isMesh) {
            o.material = cloth
            meshes.push(o)
          }
        })
        // centrato e alto 1
        const b = new Box3().setFromObject(model)
        const s = 1 / (b.max.y - b.min.y)
        model.scale.setScalar(s)
        b.setFromObject(model)
        model.position.sub(b.getCenter(new Vector3()))
        model.updateMatrixWorld(true)
        scene.add(model)
        const bb = new Box3().setFromObject(model)

        // la stampa: si cerca il punto del retro (verso +Z, il lato della foto) e ci si "appoggia" la decalcomania
        new TextureLoader().load('/merch/stampa.webp', (tex) => {
          if (!alive) return
          tex.colorSpace = SRGBColorSpace
          tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
          const y = bb.max.y - (bb.max.y - bb.min.y) * STAMPA.centro
          const ray = new Raycaster(new Vector3(0, y, bb.max.z + 1), new Vector3(0, 0, -1))
          const hit = ray.intersectObjects(meshes, false)[0]
          if (!hit) return
          const h = (bb.max.y - bb.min.y) * STAMPA.altezza
          const decalMat = new MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.85, depthTest: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })
          const geo = new DecalGeometry(hit.object, hit.point, new Euler(0, 0, 0), new Vector3(h * STAMPA.proporzione, h, h * 0.9))
          scene.add(new Mesh(geo, decalMat))
        })

        // inquadratura: si parte dal retro, leggermente di tre quarti
        const dist = 2.35
        camera.position.set(Math.sin(0.5) * dist, 0.08, Math.cos(0.5) * dist)
        controls.target.set(0, 0.02, 0)
        controls.update()
        size()
        start()
        onReady?.()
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
      start()
    })
    io.observe(el)
    const onVis = () => {
      visible = !document.hidden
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
      controls.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
    // il visore si crea una volta sola; il colore cambia con api.setColore
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    api.current?.setColore(colore)
  }, [colore])

  return <div ref={box} className={`mc-3d${failed ? ' is-failed' : ''}`} aria-hidden="true" />
}
