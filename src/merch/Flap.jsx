import { useEffect, useLayoutEffect, useRef } from 'react'

// Lettere a palette, come i tabelloni degli arrivi: ogni casella gira in avanti una paletta alla volta, dalla lettera
// che mostra a quella nuova, e l'ultima si ferma con un piccolo rimbalzo. React disegna le caselle una volta sola;
// le palette le muove il browser (Web Animations, solo transform) e le lettere stanno in data-c (CSS attr()),
// così React non le tocca. Per chi chiede meno movimento le lettere cambiano e basta.
export const LETTERE = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-'
export const CIFRE = '0123456789'

const quieto = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

function scrivi(c, parti) {
  for (let k = 0; k < 4; k++) c.b[k].dataset.c = parti[k]
}

export default function Flap({ value, from, intro = false, charset = LETTERE, steps = 9, step = 64, settle = 240, stagger = 55, delay = 0, className = '' }) {
  const box = useRef(null)
  const cells = useRef([])
  const opts = useRef(null)
  opts.current = { from, intro, charset, steps, step, settle, stagger, delay }

  useLayoutEffect(() => {
    const root = box.current
    if (!root) return
    const o = opts.current
    const statico = quieto() || typeof root.animate !== 'function'
    const prima = !cells.current.length
    cells.current.length = Math.min(cells.current.length, value.length)

    // la prossima lettera: in avanti di una, o un salto se manca troppa strada (al massimo `steps` palette)
    const avanti = (c) => {
      const n = o.charset.length
      const a = o.charset.indexOf(c.cur)
      const b = o.charset.indexOf(c.target)
      if (a < 0 || b < 0) return c.target
      const d = (b - a + n) % n
      if (d > c.budget) {
        const k = Math.max(c.budget - 1, 0)
        c.budget = k
        return o.charset[(b - k + n) % n]
      }
      c.budget--
      return o.charset[(a + 1) % n]
    }

    // una paletta: la metà alta della lettera vecchia cade in avanti, poi la metà bassa di quella nuova si posa
    const gira = (c, nuova, ultima, fatto) => {
      const vecchia = c.cur
      scrivi(c, [nuova, vecchia, vecchia, nuova])
      c.su.style.visibility = c.giu.style.visibility = 'visible'
      const ms = ultima ? o.settle : o.step
      const h = ms / 2
      const a = c.su.animate([{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(-90deg)' }], { duration: h, easing: 'cubic-bezier(0.55, 0, 0.9, 0.45)', fill: 'forwards' })
      const kf = ultima
        ? [{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(-10deg)', offset: 0.68 }, { transform: 'rotateX(0deg)' }]
        : [{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0deg)' }]
      const b = c.giu.animate(kf, { duration: ultima ? h * 1.7 : h, delay: h, easing: ultima ? 'cubic-bezier(0.22, 0.9, 0.3, 1)' : 'cubic-bezier(0.1, 0.55, 0.45, 1)', fill: 'backwards' })
      c.anim = [a, b]
      b.onfinish = () => {
        c.cur = nuova
        scrivi(c, [nuova, nuova, nuova, nuova])
        c.su.style.visibility = c.giu.style.visibility = ''
        a.cancel()
        b.cancel()
        c.anim = null
        fatto()
      }
    }

    const corri = (c) => {
      if (c.corre) return
      c.corre = true
      const via = () => {
        if (c.morta) return
        if (c.cur === c.target) {
          c.corre = false
          return
        }
        const nuova = avanti(c)
        gira(c, nuova, nuova === c.target, via)
      }
      via()
    }

    for (let i = 0; i < value.length; i++) {
      const el = root.children[i]
      if (!el) continue
      let c = cells.current[i]
      const ch = value[i]
      if (!c || c.el !== el) {
        const b = el.querySelectorAll('b')
        c = cells.current[i] = { el, b, su: el.children[2], giu: el.children[3], cur: ch, target: ch, budget: 0, corre: false, morta: false, anim: null, t: 0 }
        // si parte da `from`, o dalle caselle vuote se è l'entrata; altrimenti la lettera c'è già
        const start = statico ? ch : o.from != null ? (o.from[i] ?? ' ') : o.intro && prima ? ' ' : ch
        c.cur = start
        scrivi(c, [start, start, start, start])
      }
      c.target = ch
      if (c.cur === ch) continue
      if (statico) {
        c.cur = ch
        scrivi(c, [ch, ch, ch, ch])
        continue
      }
      // all'entrata ogni casella fa un numero di palette un po' diverso: si fermano una dopo l'altra
      c.budget = o.steps - (prima && o.intro ? Math.floor(Math.random() * 3) : 0)
      clearTimeout(c.t)
      const wait = (prima ? o.delay : 0) + i * o.stagger
      if (wait > 0 && !c.corre) c.t = setTimeout(() => corri(c), wait)
      else corri(c)
    }
  }, [value])

  useEffect(
    () => () => {
      for (const c of cells.current) {
        if (!c) continue
        c.morta = true
        clearTimeout(c.t)
        c.anim?.forEach((a) => a.cancel())
      }
    },
    [],
  )

  return (
    <span ref={box} className={`fl-row ${className}`} aria-hidden="true">
      {Array.from(value, (_, i) => (
        <span key={i} className="fl" style={{ '--i': i }}>
          <span className="fl__h fl__t">
            <b />
          </span>
          <span className="fl__h fl__b">
            <b />
          </span>
          <span className="fl__h fl__t fl__lf">
            <b />
          </span>
          <span className="fl__h fl__b fl__lf">
            <b />
          </span>
          <i className="fl__s" />
        </span>
      ))}
    </span>
  )
}
