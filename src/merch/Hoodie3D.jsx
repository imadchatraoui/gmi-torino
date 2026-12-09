import { useEffect, useRef, useState } from 'react'
import {
  Box3,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DirectionalLight,
  Group,
  HemisphereLight,
  Matrix4,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  NoColorSpace,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { t, usePrefs } from '../shared/prefs'
import HoodieFlat from './HoodieFlat.jsx'

// La felpa in 3D (public/merch/felpa.glb): modello Tripo da 5 milioni di triangoli, qui alleggerito a 60 mila.
// I dettagli fini del modello pieno (maglia, cuciture, coste) e le ombre delle pieghe sono "cotti" con Blender in due
// immagini: felpa-dettagli.webp (normal map) e felpa-ombre.webp. Il colore lo decide il sito, granata o nera.
// Stampa e logo non sono adesivi appoggiati sopra: il materiale li proietta sul tessuto (dietro la stampa dall'SVG
// vero, davanti il logo GMI Torino piccolo, a destra sopra la tasca, come sulla felpa vera), con le pieghe e le ombre.
// Si gira col dito (solo di lato: in verticale la pagina continua a scorrere) o con Fronte / Retro.
// Finché non la tocchi, un dito grigio va a destra e sinistra e la felpa lo segue. Fuori dallo schermo non disegna niente.
// colore del tessuto e del suo riflesso vellutato (sheen): la nera appena fredda, perché le luci calde non la facciano marrone
export const TINTE = { Granata: '#7a1424', Nera: '#1c1d20' }
const LUCIDO = { Granata: '#9b3a48', Nera: '#56544f' }

// dove stanno stampa e logo, nelle misure della felpa (alta 1, centrata; davanti verso +Z)
const STAMPA = { x: 0, y: 0.02, h: 0.4, proporzione: 874 / 1024 }
const LOGO = { x: 0.135, y: 0.055, h: 0.072, proporzione: 320 / 394 }
const OMBRA_MIN = 0.3 // quanto scure diventano le pieghe più chiuse (1 = niente ombre)
const GIRO_DITO = 0.5 // quanto gira la felpa mentre il dito fa vedere il gesto (radianti)
const PERIODO = 3.2 // secondi per un "sinistra-destra" del dito
// inquadratura: la felpa (alta 1) occupa la parte alta del riquadro, sotto restano l'ombra e i pulsanti
const MARGINE_SU = 0.08
const MARGINE_GIU = 0.15
const LARGHEZZA = 1.04 // la felpa girata di tre quarti è un po' più larga che di fronte
// all'arrivo la felpa entra di tre quarti, un po' più piccola e più in basso, e si gira verso il retro
const ENTRATA = { giro: 1.15, scala: 0.9, giu: 0.06, durata: 1.5 }
const GIRAVOLTA = 1.25 // secondi per il giro completo quando cambi colore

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

// immagine 1×1 al posto di dettagli e ombre finché non arrivano: lo shader è già quello giusto, niente ricompilazioni
function piatta(r, g, b) {
  const t = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1)
  t.needsUpdate = true
  return t
}

// il materiale della felpa: stampa e logo proiettati sul tessuto, dettagli e ombre delle pieghe dalle due immagini
function clothMaterial(colore) {
  const uniforms = {
    uHood: { value: new Matrix4() },
    uPrint: { value: null },
    uPrintRect: { value: [STAMPA.x, STAMPA.y, STAMPA.h * STAMPA.proporzione, STAMPA.h] },
    uPrintOn: { value: 0 },
    uLogo: { value: null },
    uLogoRect: { value: [LOGO.x, LOGO.y, LOGO.h * LOGO.proporzione, LOGO.h] },
    uLogoOn: { value: 0 },
    uAoMin: { value: OMBRA_MIN },
  }
  const m = new MeshPhysicalMaterial({
    color: new Color(TINTE[colore] || TINTE.Nera),
    roughness: 0.9,
    metalness: 0,
    sheen: 0.7,
    sheenRoughness: 0.55,
    sheenColor: new Color(LUCIDO[colore] || LUCIDO.Nera),
    normalMap: piatta(128, 128, 255),
    aoMap: piatta(255, 255, 255),
    aoMapIntensity: 0, // le ombre delle pieghe le mette lo shader qui sotto, su tutta la luce
  })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uHood;\nvarying vec3 vHoodPos;\nvarying vec3 vHoodNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHoodPos = (uHood * vec4(transformed, 1.0)).xyz;\nvHoodNormal = mat3(uHood) * objectNormal;')
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uPrint; uniform vec4 uPrintRect; uniform float uPrintOn;
uniform sampler2D uLogo; uniform vec4 uLogoRect; uniform float uLogoOn;
uniform float uAoMin;
varying vec3 vHoodPos; varying vec3 vHoodNormal;
vec4 hoodDecal(sampler2D tex, vec4 rect, vec2 p, float mirror) {
  vec2 uv = (p - rect.xy) / rect.zw + 0.5;
  uv.x = mix(uv.x, 1.0 - uv.x, mirror);
  vec4 c = texture2D(tex, clamp(uv, 0.0, 1.0));
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  return vec4(c.rgb, c.a * inside);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `{
  vec3 hn = normalize(vHoodNormal);
  // dietro: la stampa (vista da dietro la destra e la sinistra si scambiano)
  vec4 pr = hoodDecal(uPrint, uPrintRect, vHoodPos.xy, 1.0);
  float back = smoothstep(0.12, 0.42, -hn.z) * step(vHoodPos.z, -0.04) * uPrintOn;
  diffuseColor.rgb = mix(diffuseColor.rgb, pr.rgb, pr.a * back);
  // davanti: il logo
  vec4 lg = hoodDecal(uLogo, uLogoRect, vHoodPos.xy, 0.0);
  float front = smoothstep(0.12, 0.42, hn.z) * step(0.04, vHoodPos.z) * uLogoOn;
  diffuseColor.rgb = mix(diffuseColor.rgb, lg.rgb, lg.a * front);
}
#ifdef USE_AOMAP
  diffuseColor.rgb *= mix(vec3(uAoMin), vec3(1.0), texture2D(aoMap, vAoMapUv).r);
#endif
#ifdef USE_COLOR
  diffuseColor.rgb *= mix(vec3(uAoMin), vec3(1.0), vColor.rgb);
#endif`,
      )
  }
  return { material: m, uniforms }
}

const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)

export default function Hoodie3D({ colore = 'Nera', fallbackColor }) {
  const { lang } = usePrefs()
  const tr = (v) => t(v, lang)
  const box = useRef(null)
  const finger = useRef(null)
  const floor = useRef(null)
  const api = useRef(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [touched, setTouched] = useState(false)
  const [side, setSide] = useState('retro')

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
    renderer.toneMappingExposure = 1.1
    const canvas = renderer.domElement
    canvas.setAttribute('aria-hidden', 'true')
    el.prepend(canvas)

    const scene = new Scene()
    const camera = new PerspectiveCamera(26, 1, 0.05, 50)
    // luce da studio: morbida dall'alto, una principale di tre quarti, una di riempimento
    // e due di contorno da dietro (anche la felpa nera si stacca dal fondo scuro)
    scene.add(new HemisphereLight('#fff4e6', '#2e2422', 2.1))
    const key = new DirectionalLight('#fff8ef', 2.7)
    key.position.set(2.2, 3, 4)
    scene.add(key)
    const fill = new DirectionalLight('#f3f0ff', 0.8)
    fill.position.set(-3.5, 0.6, 2.5)
    scene.add(fill)
    for (const x of [-3, 3]) {
      const rim = new DirectionalLight('#ffe9cc', 2.2)
      rim.position.set(x, 1.6, -3.2)
      scene.add(rim)
    }

    const turn = new Group() // gira questo
    scene.add(turn)
    const { material: cloth, uniforms } = clothMaterial(colore)
    const target = new Color(cloth.color)
    const targetSheen = new Color(cloth.sheenColor)

    // ---- giro: col dito (solo orizzontale, con un po' di inerzia) o con i pulsanti ----
    // `rot` è il giro della felpa; entrata e giravolta si aggiungono sopra (e alla fine valgono zero)
    let angle = Math.PI // si parte dal retro, con la stampa
    let rot = angle
    let intro = reduce ? null : { t: 0 }
    let spin = null
    let coloreOra = colore
    let vel = 0
    let hint = !reduce // il dito che fa vedere il gesto, finché non la tocchi
    let hintT = 0
    let tween = null // giro animato verso fronte o retro
    let drag = null
    let lastSide = 'retro'
    const stopHint = () => {
      if (!hint) return
      hint = false
      angle = rot // riparte da dov'era, senza scatti
      setTouched(true)
    }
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
        stopHint()
        tween = null
      }
      const w = el.clientWidth || 1
      const d = (dx / w) * Math.PI * 1.5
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
    let modelReady = false
    const size = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      // metà dell'altezza vista all'altezza della felpa: alta 1 tra i due margini, e larga abbastanza anche di tre quarti
      const tan = Math.tan((camera.fov * Math.PI) / 360)
      const half = Math.max(1 / (2 * (1 - MARGINE_SU - MARGINE_GIU)), LARGHEZZA / (2 * camera.aspect * 0.92))
      const dist = half / tan
      // la felpa sta al centro dello spazio sopra la fascia dei pulsanti
      const cy = -MARGINE_GIU * half
      camera.position.set(0, cy + 0.02, dist)
      camera.lookAt(0, cy, 0)
      camera.updateProjectionMatrix()
      // l'ombra a terra, sotto l'orlo della felpa
      if (floor.current) floor.current.style.top = `${(((cy + half + 0.5) / (2 * half)) * 100).toFixed(2)}%`
    }
    const loop = (now) => {
      frame = 0
      if (!alive || !visible) return
      const dt = Math.min((now - (last || now)) / 1000, 0.05)
      last = now
      const c = cloth.color
      if (Math.abs(c.r - target.r) + Math.abs(c.g - target.g) + Math.abs(c.b - target.b) > 0.002) {
        c.lerp(target, 0.12) // passaggio morbido tra i due colori
        cloth.sheenColor.lerp(targetSheen, 0.12)
      } else {
        c.copy(target)
        cloth.sheenColor.copy(targetSheen)
      }
      let moving = !c.equals(target)
      if (tween) {
        tween.t = Math.min(1, tween.t + dt / tween.dur)
        angle = tween.from + (tween.to - tween.from) * ease(tween.t)
        rot = angle
        if (tween.t >= 1) tween = null
        moving = true
      } else if (hint) {
        if (!intro) hintT += dt // il dito parte quando la felpa ha finito di entrare
        const s = Math.sin((hintT / PERIODO) * Math.PI * 2)
        rot = angle + s * GIRO_DITO
        if (finger.current) finger.current.style.transform = `translate3d(${(s * 38).toFixed(1)}px,0,0)`
        moving = true
      } else {
        if (!drag) {
          angle += vel
          vel *= 0.92
        }
        rot += (angle - rot) * 0.35
        moving = moving || drag || Math.abs(vel) > 0.0005 || Math.abs(angle - rot) > 0.0005
      }
      // l'entrata (si gira, cresce, sale) e la giravolta del cambio colore, sopra al giro
      let fx = 0
      if (intro) {
        intro.t = Math.min(1, intro.t + dt / ENTRATA.durata)
        const e = 1 - Math.pow(1 - intro.t, 3)
        fx += (1 - e) * ENTRATA.giro
        turn.scale.setScalar(ENTRATA.scala + (1 - ENTRATA.scala) * e)
        turn.position.y = -ENTRATA.giu * (1 - e)
        if (intro.t >= 1) intro = null
        moving = true
      }
      if (spin) {
        spin.t = Math.min(1, spin.t + dt / GIRAVOLTA)
        fx += Math.PI * 2 * ease(spin.t) // alla fine è un giro intero: uguale a zero, niente scatti
        if (spin.t >= 1) spin = null
        moving = true
      }
      turn.rotation.y = rot + fx
      // quale lato si vede: accende Fronte o Retro
      const now2 = Math.cos(turn.rotation.y) >= 0 ? 'fronte' : 'retro'
      if (now2 !== lastSide) {
        lastSide = now2
        setSide(now2)
      }
      renderer.render(scene, camera)
      if (moving) frame = requestAnimationFrame(loop)
      else last = 0
    }
    function start() {
      if (!frame && alive && visible && modelReady) frame = requestAnimationFrame(loop)
    }

    const tex = new TextureLoader()
    const loadDecal = (url, slot, on) =>
      tex.load(url, (t2) => {
        if (!alive) return
        t2.colorSpace = SRGBColorSpace
        t2.wrapS = t2.wrapT = ClampToEdgeWrapping
        t2.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
        uniforms[slot].value = t2
        uniforms[on].value = 1
        start()
      })
    // dettagli e ombre: partono subito, insieme al modello; se arrivano dopo, prendono il posto delle 1×1
    const loadMap = (url, slot) =>
      tex.load(url, (t2) => {
        if (!alive || !cloth[slot]) return t2.dispose()
        t2.flipY = false // coordinate come nel glTF
        t2.colorSpace = NoColorSpace // sono dati, non colori
        t2.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
        cloth[slot].dispose()
        cloth[slot] = t2
        start()
      })
    loadMap('/merch/felpa-dettagli.webp', 'normalMap')
    loadMap('/merch/felpa-ombre.webp', 'aoMap')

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
            o.material = cloth
            meshes.push(o)
          }
        })
        // un file senza coordinate delle immagini (uv) non può usarle; ombre nei vertici solo se ci sono
        const geo = meshes[0].geometry
        if (!geo.attributes.uv) {
          for (const k of ['normalMap', 'aoMap']) {
            cloth[k].dispose()
            cloth[k] = null
          }
        } else if (!geo.attributes.tangent) cloth.normalScale.set(1, -1) // convenzione del glTF senza tangenti
        cloth.vertexColors = !!geo.attributes.color
        // centrata e alta 1 (il file lo è già: qui solo per sicurezza)
        let b = new Box3().setFromObject(model)
        model.scale.multiplyScalar(1 / (b.max.y - b.min.y))
        model.updateMatrixWorld(true)
        b = new Box3().setFromObject(model)
        model.position.sub(b.getCenter(new Vector3()))
        turn.add(model)
        turn.rotation.y = 0
        turn.updateMatrixWorld(true)
        // dai vertici del file alle misure della felpa (per stampa e logo)
        const inv = new Matrix4().copy(turn.matrixWorld).invert()
        uniforms.uHood.value.multiplyMatrices(inv, meshes[0].matrixWorld)
        // la prima immagine è già quella dell'entrata
        turn.rotation.y = angle + (intro ? ENTRATA.giro : 0)
        if (intro) {
          turn.scale.setScalar(ENTRATA.scala)
          turn.position.y = -ENTRATA.giu
        }

        loadDecal('/merch/stampa.webp', 'uPrint', 'uPrintOn')
        loadDecal('/brand/gmi-torino-scuro-320.png', 'uLogo', 'uLogoOn')

        size()
        modelReady = true
        // prima immagine disegnata subito, poi la dissolvenza
        renderer.render(scene, camera)
        setReady(true)
        start()
      },
      undefined,
      () => setFailed(true),
    )

    const ro = new ResizeObserver(() => {
      size()
      if (modelReady) renderer.render(scene, camera)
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
        if (c === coloreOra) return
        coloreOra = c
        target.set(TINTE[c] || TINTE.Nera)
        targetSheen.set(LUCIDO[c] || LUCIDO.Nera)
        // una giravolta per far vedere il colore nuovo da tutti i lati
        if (!reduce && modelReady && !drag && !spin) spin = { t: 0 }
        start()
      },
      // giro animato verso il davanti (0) o il retro (π), dalla parte più corta
      show: (where) => {
        stopHint()
        vel = 0
        const from = rot
        const base = where === 'fronte' ? 0 : Math.PI
        const k = Math.round((from - base) / (2 * Math.PI))
        const to = base + k * 2 * Math.PI
        if (Math.abs(to - from) < 0.001) return
        if (reduce) {
          angle = to
          rot = to
          tween = null
        } else tween = { from, to, t: 0, dur: 0.55 + Math.min(Math.abs(to - from), Math.PI) * 0.12 }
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
      cloth.normalMap?.dispose()
      cloth.aoMap?.dispose()
      cloth.dispose()
      uniforms.uPrint.value?.dispose()
      uniforms.uLogo.value?.dispose()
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
      <div ref={floor} className="mc-3d__floor" aria-hidden="true" />
      {!ready && <HoodieFlat color={fallbackColor} />}
      {ready && (
        <div className={`mc-finger${touched ? ' is-gone' : ''}`} aria-hidden="true">
          <span className="mc-finger__track" />
          <span ref={finger} className="mc-finger__hand">
            <Finger />
          </span>
        </div>
      )}
      <div className="mc-views" role="group" aria-label={tr({ it: 'Vista della felpa', en: 'Hoodie view' })}>
        {[
          ['fronte', { it: 'Fronte', en: 'Front' }],
          ['retro', { it: 'Retro', en: 'Back' }],
        ].map(([k, label]) => (
          <button key={k} type="button" aria-pressed={side === k} disabled={!ready} onClick={() => api.current?.show(k)}>
            {tr(label)}
          </button>
        ))}
      </div>
    </div>
  )
}
