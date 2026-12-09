import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { t, usePrefs } from '../shared/prefs'
import SiteFooter from '../shared/SiteFooter'
import SiteHeader from '../shared/SiteHeader'
import { scrollToEl } from '../shared/smoothScroll'
import Flap, { CIFRE } from './Flap.jsx'
import HoodieFlat from './HoodieFlat.jsx'

// gmitorino.org/merch: le 30 felpe numerate. Si sceglie colore, taglia e numero (ogni numero ha il suo colore e la sua
// taglia), il numero resta tenuto per te 5 minuti mentre lasci i dati, poi la prenotazione; si paga alla consegna.
// Felpe e prenotazioni stanno nel foglio Google (api/merch.js, google/merch.gs): se nel foglio si toglie la spunta
// "Presa", la felpa torna libera anche qui, al giro successivo (la pagina rilegge le felpe ogni 15 secondi).

// La felpa 3D (Hoodie3D.jsx, three.js, modello in public/merch/felpa.glb). Con MODELLO_3D = false, o se il telefono
// non regge il 3D, resta la felpa disegnata (HoodieFlat), con lo stesso colore e la stessa stampa.
const MODELLO_3D = true
const Hoodie3D = lazy(() => import('./Hoodie3D.jsx')) // three.js solo su questa pagina, dopo il resto

const COLORI = {
  Nera: { it: 'Nera', en: 'Black', hex: '#1b1718', pl: 'nere', one: 'nera' },
  Granata: { it: 'Granata', en: 'Maroon', hex: '#7a1424', pl: 'granata', one: 'granata' },
}
const ORDINE_TAGLIE = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
// «Come pagare» arriva dal foglio (Impostazioni), scritto in italiano. In inglese la frase di partenza ha la sua
// traduzione qui; un testo diverso scritto nel foglio resta in italiano, segnato come tale per i lettori di schermo.
const PAGAMENTO_EN = {
  'Paghi alla consegna, in contanti o con Satispay.': 'You pay on delivery, in cash or with Satispay.',
  'Paghi alla consegna.': 'You pay on delivery.',
}
function Pagamento({ testo, lang }) {
  if (lang !== 'en') return testo
  return PAGAMENTO_EN[testo.trim()] || <span lang="it">{testo}</span>
}
const BLOCCO = 5 * 60 // secondi per completare la prenotazione (lo decide lo script: arriva con i dati)
const MIE = 'gmi-merch' // le prenotazioni fatte da questo telefono (la ricevuta resta anche senza rete)
const TOKEN = 'gmi-merch-token' // chi sei per il blocco del numero (solo per questa visita)
// La password (se nel foglio c'è): chi è già entrato da questo telefono vede subito la pagina, chi no aspetta la risposta
// invece di vedere la pagina e poi la richiesta della password. La password vera resta in un cookie che la pagina non legge.
const ENTRATO = 'gmi-merch-entrato'

function ricorda(entrato) {
  try {
    if (entrato) localStorage.setItem(ENTRATO, '1')
    else localStorage.removeItem(ENTRATO)
  } catch {
    /* modalità privata */
  }
}

function giaEntrato() {
  try {
    return localStorage.getItem(ENTRATO) === '1'
  } catch {
    return false
  }
}

const pad = (n) => String(n).padStart(2, '0')

function readMine() {
  try {
    return JSON.parse(localStorage.getItem(MIE)) || []
  } catch {
    return []
  }
}

function saveMine(order) {
  try {
    localStorage.setItem(MIE, JSON.stringify([order, ...readMine()].slice(0, 10)))
  } catch {
    /* modalità privata: resta la mail */
  }
}

function sessionToken() {
  const nuovo = () => (globalThis.crypto?.randomUUID?.() || `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`).replace(/[^\w-]/g, '')
  try {
    let v = sessionStorage.getItem(TOKEN)
    if (!v) {
      v = nuovo()
      sessionStorage.setItem(TOKEN, v)
    }
    return v
  } catch {
    return nuovo()
  }
}

async function post(body) {
  const r = await fetch('/api/merch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return r.json().catch(() => ({ ok: false, errore: 'rete' }))
}

// lascia il numero tenuto (indietro, cambio numero, pagina chiusa)
function release(hold, beacon = false) {
  if (!hold?.token) return
  const body = JSON.stringify({ azione: 'libera', n: hold.n, token: hold.token })
  if (beacon && navigator.sendBeacon) navigator.sendBeacon('/api/merch', new Blob([body], { type: 'text/plain' }))
  else fetch('/api/merch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
}

function Clock() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 4.6V8l2.2 1.4" />
    </svg>
  )
}

function Check() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 12.5l4.2 4.2L19 7" />
    </svg>
  )
}

// occhio per mostrare la password; barrato quando si vede già
function Eye({ off }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M4 4l16 16" />}
    </svg>
  )
}

export default function MerchPage() {
  const { lang } = usePrefs()
  const tr = (v) => t(v, lang)
  const euro = (v) => new Intl.NumberFormat(lang === 'en' ? 'en-IE' : 'it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: v % 1 ? 2 : 0 }).format(v)

  const [data, setData] = useState(null)
  const [error, setError] = useState(false)
  const [colore, setColore] = useState('Nera')
  const [taglia, setTaglia] = useState('')
  const [sel, setSel] = useState(null) // il numero scelto: una felpa per prenotazione
  const [step, setStep] = useState('choose') // choose | details | done
  const [hold, setHold] = useState(null) // { n, token, until }: il numero tenuto per te mentre scrivi i dati
  const [left, setLeft] = useState(0)
  const [holding, setHolding] = useState(false)
  const [form, setForm] = useState({ nome: '', cognome: '', email: '', telefono: '', note: '', ok: false })
  const [sending, setSending] = useState(false)
  const [msg, setMsg] = useState('')
  const [receipt, setReceipt] = useState(null)
  const [mine, setMine] = useState(readMine)
  const [ctaVisible, setCtaVisible] = useState(true)
  // la porta: 'checking' (si chiede al foglio se serve la password), 'locked' (serve), 'open'
  const [gate, setGate] = useState(() => (giaEntrato() ? 'open' : 'checking'))
  const [pw, setPw] = useState('')
  const [pwShow, setPwShow] = useState(false)
  const [pwBusy, setPwBusy] = useState(false)
  const [pwErr, setPwErr] = useState('')
  // i numeri arrivano a palette una volta sola, quando la griglia entra nello schermo: wait → play → done
  const [gridFx, setGridFx] = useState('wait')
  const token = useRef(null)
  const ctaRef = useRef(null)
  const holdRef = useRef(null)
  const pwField = useRef(null)
  const gridRef = useRef(null)
  const tiltRef = useRef(null)
  holdRef.current = hold
  if (!token.current && typeof window !== 'undefined') token.current = sessionToken()

  // password cambiata nel foglio (o mai data): si torna alla porta
  const lock = useCallback(() => {
    ricorda(false)
    setGate('locked')
    setHold(null)
    setStep('choose')
    setMsg('')
  }, [])

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/merch', { headers: { Accept: 'application/json' } })
      if (r.status === 401) return lock()
      if (!r.ok) throw new Error(String(r.status))
      const d = await r.json()
      setData(d)
      setError(false)
      setGate('open')
      ricorda(true)
      // la felpa scelta, se nel frattempo l'ha presa (o la sta prenotando) qualcun altro, esce dalla scelta
      setSel((s) => {
        if (!s || holdRef.current?.n === s) return s
        return d.felpe.find((f) => f.n === s)?.stato === 'libera' ? s : null
      })
    } catch {
      setError(true)
    }
  }, [lock])

  // numeri sempre aggiornati: si rilegge ogni 15 s con la pagina in vista, e subito quando si torna sulla pagina
  const locked = gate === 'locked'
  useEffect(() => {
    if (locked) return undefined
    load()
    if (step === 'done') return undefined
    const id = setInterval(() => !document.hidden && load(), 15000)
    const onVis = () => !document.hidden && load()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [load, step, locked])

  // la password: giusta = cookie per 30 giorni e subito le felpe; sbagliata = il campo trema e si riprova
  const enter = async (e) => {
    e.preventDefault()
    if (pwBusy) return
    const p = pw.trim()
    const wrong = (text) => {
      setPwErr(text)
      const el = pwField.current
      if (el?.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        el.animate([{ transform: 'none' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' })
      }
      el?.querySelector('input')?.focus()
    }
    if (!p) return wrong(tr({ it: 'Scrivi la password.', en: 'Enter the password.' }))
    setPwBusy(true)
    setPwErr('')
    try {
      const r = await fetch('/api/merch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ azione: 'entra', password: p }) })
      const d = await r.json().catch(() => ({}))
      if (r.ok && Array.isArray(d.felpe)) {
        setData(d)
        setError(false)
        setPw('')
        setGate('open')
        ricorda(true)
        scrollTo({ top: 0, behavior: 'instant' })
        return
      }
      if (d.errore === 'password') return wrong(tr({ it: 'Password sbagliata. Riprova.', en: 'Wrong password. Try again.' }))
      if (d.errore === 'troppe-richieste') return wrong(tr({ it: 'Troppi tentativi: riprova fra qualche minuto.', en: 'Too many attempts: try again in a few minutes.' }))
      wrong(tr({ it: 'Il sistema non risponde. Riprova fra poco.', en: 'The system is not responding. Please try again shortly.' }))
    } catch {
      wrong(tr({ it: 'Connessione assente: riprova.', en: 'No connection: please try again.' }))
    } finally {
      setPwBusy(false)
    }
  }

  // il conto alla rovescia del numero tenuto
  useEffect(() => {
    if (!hold) return undefined
    const tick = () => setLeft(Math.max(0, Math.ceil((hold.until - Date.now()) / 1000)))
    tick()
    const id = setInterval(tick, 500)
    return () => clearInterval(id)
  }, [hold])

  // pagina chiusa o lasciata: il numero torna subito libero per gli altri
  useEffect(() => {
    const onHide = () => release(holdRef.current, true)
    window.addEventListener('pagehide', onHide)
    return () => window.removeEventListener('pagehide', onHide)
  }, [])

  // titolo della scheda: davanti alla password niente felpe, solo "merch incoming"
  const aperta = gate === 'open'
  useEffect(() => {
    document.title = aperta ? t({ it: 'Felpe numerate · GMI Torino', en: 'Numbered hoodies · GMI Torino' }, lang) : 'Merch incoming · GMI Torino'
  }, [aperta, lang])

  // sul computer il tabellone di "merch incoming" si inclina un poco verso il puntatore
  useEffect(() => {
    const el = tiltRef.current
    if (aperta || !el || !matchMedia('(hover: hover) and (pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    let rx = 0
    let ry = 0
    let tx = 0
    let ty = 0
    let raf = 0
    const tick = () => {
      rx += (tx - rx) * 0.08
      ry += (ty - ry) * 0.08
      el.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`
      raf = Math.abs(tx - rx) + Math.abs(ty - ry) > 0.02 ? requestAnimationFrame(tick) : 0
    }
    const go = () => {
      if (!raf) raf = requestAnimationFrame(tick)
    }
    const onMove = (e) => {
      const r = el.getBoundingClientRect()
      const x = (e.clientX - (r.left + r.width / 2)) / (innerWidth / 2)
      const y = (e.clientY - (r.top + r.height / 2)) / (innerHeight / 2)
      ty = Math.max(-1, Math.min(1, x)) * 9
      tx = Math.max(-1, Math.min(1, y)) * -7
      go()
    }
    const onLeave = () => {
      tx = 0
      ty = 0
      go()
    }
    addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
    }
  }, [aperta])

  // la griglia dei numeri: parte quando si vede (sul telefono sta più in basso), poi resta ferma
  useEffect(() => {
    if (!data || gridFx !== 'wait') return undefined
    const el = gridRef.current
    if (!el) return undefined
    if (typeof IntersectionObserver === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setGridFx('done')
      return undefined
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        setGridFx('play')
      },
      { rootMargin: '0px 0px -12% 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [data, gridFx, step])

  useEffect(() => {
    if (gridFx !== 'play') return undefined
    const id = setTimeout(() => setGridFx('done'), 1400)
    return () => clearTimeout(id)
  }, [gridFx])

  // la barra in basso (telefono) compare solo quando il pulsante Prenota non si vede
  useEffect(() => {
    const el = ctaRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return undefined
    const io = new IntersectionObserver(([e]) => setCtaVisible(e.isIntersecting), { rootMargin: '0px 0px -64px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [step, data])

  const felpe = data?.felpe ?? []
  const totale = felpe.length || 30
  const durata = data?.blocco || BLOCCO
  const statoDi = (f) => (hold?.n === f.n ? 'libera' : f.stato)
  const libere = felpe.filter((f) => statoDi(f) === 'libera')
  const inAttesa = felpe.filter((f) => statoDi(f) === 'attesa')
  const prese = felpe.filter((f) => f.stato === 'presa').length
  const colori = useMemo(() => {
    const c = Object.keys(COLORI).filter((k) => !felpe.length || felpe.some((f) => f.colore === k))
    return c.length ? c : Object.keys(COLORI)
  }, [felpe])
  const taglie = useMemo(() => {
    const s = ORDINE_TAGLIE.filter((k) => felpe.some((f) => f.taglia === k))
    return s.length ? s : ['S', 'M', 'L', 'XL']
  }, [felpe])
  const conta = (fn) => libere.filter(fn).length
  const scelta = felpe.find((f) => f.n === sel) ?? null
  const mostra = scelta?.colore ?? colore // il colore della felpa 3D
  const altro = colori.find((c) => c !== colore)
  const soldOut = data && !libere.length && !inAttesa.length
  const quasi = data && !libere.length && inAttesa.length > 0
  const liberiQui = conta((f) => f.colore === colore && (!taglia || f.taglia === taglia))
  const nomeColore = (c, n = 2) => (lang === 'en' ? COLORI[c].en.toLowerCase() : n === 1 ? COLORI[c].one : COLORI[c].pl)
  const label = (f) => `${tr(COLORI[f.colore] ?? { it: f.colore, en: f.colore })} · ${f.taglia}`

  // all'apertura, se il colore di partenza è finito, si parte dall'altro
  const primo = useRef(true)
  useEffect(() => {
    if (!data || !primo.current) return
    primo.current = false
    const free = (c) => data.felpe.some((f) => f.colore === c && f.stato === 'libera')
    if (!free(colore) && altro && free(altro)) setColore(altro)
  }, [data, colore, altro])

  const chooseColore = (c) => {
    setColore(c)
    setMsg('')
    if (scelta && scelta.colore !== c) setSel(null)
  }
  const chooseTaglia = (s) => {
    setTaglia(s)
    setMsg('')
    if (scelta && scelta.taglia !== s) setSel(null)
  }
  const pick = (f) => {
    if (statoDi(f) !== 'libera') return
    setMsg('')
    setColore(f.colore)
    setTaglia(f.taglia)
    setSel(f.n)
  }

  const errori = (d, n) =>
    ({
      presa: { it: `Il N° ${pad(n)} è appena stato preso. Scegline un altro.`, en: `N° ${pad(n)} was just taken. Please pick another one.` },
      prese: { it: `Il N° ${pad(n)} è appena stato preso. Scegline un altro.`, en: `N° ${pad(n)} was just taken. Please pick another one.` },
      attesa: {
        it: `Qualcuno sta prenotando il N° ${pad(n)} proprio adesso. Se non conclude, torna libero entro ${Math.max(1, Math.ceil((d.secondi || durata) / 60))} min.`,
        en: `Someone is booking N° ${pad(n)} right now. If they don’t finish, it frees up within ${Math.max(1, Math.ceil((d.secondi || durata) / 60))} min.`,
      },
      chiusa: { it: 'Le prenotazioni sono chiuse in questo momento.', en: 'Bookings are closed right now.' },
      troppe: { it: 'Si può prenotare una felpa per volta.', en: 'You can book one hoodie at a time.' },
      dati: { it: 'Controlla nome, cognome ed email.', en: 'Please check name, surname and email.' },
      'troppe-richieste': { it: 'Troppi tentativi di fila: riprova fra qualche minuto.', en: 'Too many attempts in a row: try again in a few minutes.' },
      foglio: { it: 'Il sistema delle prenotazioni non risponde. Riprova fra poco.', en: 'The booking system is not responding. Please try again shortly.' },
    })[d.errore]

  // dopo ogni passo si va dritti al punto: scelta, dati o ricevuta (due frame: il passo nuovo è già disegnato)
  const goTo = (id) => requestAnimationFrame(() => requestAnimationFrame(() => scrollToEl(document.getElementById(id))))

  // Prenota: prima si tiene il numero (5 minuti, nessun altro può prenderlo), poi i dati
  const startBooking = async () => {
    if (!scelta || holding) return
    setHolding(true)
    setMsg('')
    try {
      const d = await post({ azione: 'blocca', n: scelta.n, token: token.current })
      if (d.errore === 'password') return lock()
      if (d.ok) {
        if (d.token) token.current = d.token
        setHold({ n: scelta.n, token: d.token || token.current, until: Date.now() + (d.secondi || durata) * 1000 })
        setStep('details')
        goTo('mc-dati')
        return
      }
      if (d.errore === 'dati') {
        // lo script del foglio non tiene ancora i numeri: si va avanti senza conto alla rovescia
        setHold(null)
        setStep('details')
        goTo('mc-dati')
        return
      }
      setMsg(tr(errori(d, scelta.n) || { it: 'Non siamo riusciti a tenere il numero. Riprova.', en: 'We could not hold the number. Please try again.' }))
      if (['presa', 'prese', 'attesa'].includes(d.errore)) {
        setSel(null)
        load()
      }
    } catch {
      setMsg(tr({ it: 'Connessione assente: riprova.', en: 'No connection: please try again.' }))
    } finally {
      setHolding(false)
    }
  }

  // tempo scaduto e nessuno l'ha preso: si può tenere di nuovo
  const holdAgain = async () => {
    if (!scelta || holding) return
    setHolding(true)
    setMsg('')
    try {
      const d = await post({ azione: 'blocca', n: scelta.n, token: token.current })
      if (d.errore === 'password') return lock()
      if (d.ok) setHold({ n: scelta.n, token: d.token || token.current, until: Date.now() + (d.secondi || durata) * 1000 })
      else {
        setMsg(tr(errori(d, scelta.n) || { it: 'Non siamo riusciti a tenere il numero. Riprova.', en: 'We could not hold the number. Please try again.' }))
        if (['presa', 'prese', 'attesa'].includes(d.errore)) {
          setHold(null)
          setSel(null)
          setStep('choose')
          load()
        }
      }
    } catch {
      setMsg(tr({ it: 'Connessione assente: riprova.', en: 'No connection: please try again.' }))
    } finally {
      setHolding(false)
    }
  }

  const backToChoose = () => {
    release(hold)
    setHold(null)
    setStep('choose')
    setMsg('')
    load()
    goTo('mc-scegli')
  }

  const submit = async (e) => {
    e.preventDefault()
    if (sending || !scelta) return
    setSending(true)
    setMsg('')
    try {
      const d = await post({ azione: 'prenota', n: scelta.n, token: hold?.token || token.current, nome: form.nome, cognome: form.cognome, email: form.email, telefono: form.telefono, note: form.note })
      if (d.errore === 'password') return lock()
      if (d.ok) {
        const order = { ...d, nome: form.nome, cognome: form.cognome, email: form.email }
        if (!d.demo) {
          saveMine(order)
          setMine(readMine())
        }
        setReceipt(order)
        setHold(null)
        setStep('done')
        setSel(null)
        load()
        goTo('mc-ricevuta')
        return
      }
      setMsg(tr(errori(d, scelta.n) || { it: 'Non siamo riusciti a prenotare. Riprova fra poco.', en: 'We could not complete the booking. Please try again shortly.' }))
      if (['presa', 'prese', 'attesa'].includes(d.errore)) {
        setHold(null)
        setSel(null)
        setStep('choose')
        await load()
        goTo('mc-scegli')
      }
    } catch {
      setMsg(tr({ it: 'Connessione assente: riprova.', en: 'No connection: please try again.' }))
    } finally {
      setSending(false)
    }
  }

  const field = (k) => ({ value: form[k], onInput: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) })
  const expired = hold && left === 0
  const prezzo = data?.prezzo ? euro(data.prezzo) : tr({ it: 'Prezzo in arrivo', en: 'Price coming soon' })

  // messaggio quando nel colore o nella taglia scelti non resta niente
  const vuoto = (() => {
    if (!data || soldOut || liberiQui > 0) return null
    const altroColore = altro ? conta((f) => f.colore === altro && (!taglia || f.taglia === taglia)) : 0
    if (!taglia || !conta((f) => f.colore === colore)) {
      return {
        testo: tr({ it: `Le felpe ${nomeColore(colore)} sono finite.`, en: `The ${nomeColore(colore)} hoodies are sold out.` }),
        azione: altro && conta((f) => f.colore === altro) ? [tr({ it: `Guarda le ${nomeColore(altro)}`, en: `See the ${nomeColore(altro)} ones` }), () => chooseColore(altro)] : null,
      }
    }
    if (altroColore) {
      return {
        testo: tr({ it: `La taglia ${taglia} ${nomeColore(colore, 1)} è finita.`, en: `Size ${taglia} in ${nomeColore(colore)} is sold out.` }),
        azione: [
          tr({
            it: `In ${taglia} ${altroColore === 1 ? `resta 1 felpa ${nomeColore(altro, 1)}` : `restano ${altroColore} felpe ${nomeColore(altro)}`}`,
            en: `${altroColore} ${nomeColore(altro)} left in ${taglia}`,
          }),
          () => chooseColore(altro),
        ],
      }
    }
    return {
      testo: tr({ it: `La taglia ${taglia} è finita, in tutti e due i colori.`, en: `Size ${taglia} is sold out in both colours.` }),
      azione: [tr({ it: 'Guarda le altre taglie', en: 'See the other sizes' }), () => setTaglia('')],
    }
  })()

  const cellLabel = (f, st) =>
    `${pad(f.n)}, ${label(f)}, ${
      st === 'presa'
        ? tr({ it: 'già presa', en: 'taken' })
        : st === 'attesa'
          ? tr({ it: 'qualcuno la sta prenotando', en: 'someone is booking it' })
          : st === 'no'
            ? tr({ it: 'non disponibile', en: 'not available' })
            : tr({ it: 'libera', en: 'available' })
    }`

  // ---------- la porta: la password (solo se nel foglio ce n'è una). Niente felpe: solo "merch incoming" ----------
  if (gate !== 'open') {
    return (
      <>
        <SiteHeader page="merch" />
        <main id="main" tabIndex={-1} className="mc">
          <section className="mc-gate" aria-labelledby="mc-gate-title">
            <h1 id="mc-gate-title" className="mc-gate__title">
              <span className="sr-only">Merch incoming</span>
              <span className="mc-board" aria-hidden="true">
                <span ref={tiltRef} className="mc-board__tilt">
                  <Flap value="MERCH" intro steps={10} delay={250} />
                  <Flap value="INCOMING" intro steps={10} delay={520} className="is-gold" />
                </span>
              </span>
            </h1>
            {gate === 'checking' ? (
              error ? (
                <p className="mc-msg" role="alert">
                  {tr({ it: 'Non riusciamo a caricare la pagina.', en: 'We cannot load the page.' })}{' '}
                  <button type="button" className="mc-link" onClick={load}>
                    {tr({ it: 'Riprova', en: 'Retry' })}
                  </button>
                </p>
              ) : (
                <span className="mc-gate__load" role="status">
                  <span className="sr-only">{tr({ it: 'Un attimo…', en: 'One moment…' })}</span>
                </span>
              )
            ) : (
              <form className="mc-gate__form" onSubmit={enter} noValidate>
                <label className="mc-gate__label" htmlFor="mc-gate-pw">
                  Password
                </label>
                <div className="mc-gate__field" ref={pwField}>
                  <input
                    id="mc-gate-pw"
                    type={pwShow ? 'text' : 'password'}
                    value={pw}
                    onInput={(e) => {
                      setPw(e.target.value)
                      if (pwErr) setPwErr('')
                    }}
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="go"
                    aria-invalid={pwErr ? 'true' : undefined}
                    aria-describedby={pwErr ? 'mc-gate-err' : undefined}
                  />
                  <button type="button" className="mc-gate__eye" aria-label={tr({ it: 'Mostra la password', en: 'Show password' })} aria-pressed={pwShow} onClick={() => setPwShow((v) => !v)}>
                    <Eye off={pwShow} />
                  </button>
                </div>
                {pwErr && (
                  <p id="mc-gate-err" className="mc-msg" role="alert">
                    {pwErr}
                  </p>
                )}
                <button type="submit" className="mc-btn mc-btn--primary" disabled={pwBusy}>
                  {pwBusy ? tr({ it: 'Un attimo…', en: 'One moment…' }) : tr({ it: 'Entra', en: 'Enter' })}
                </button>
              </form>
            )}
          </section>
        </main>
        <SiteFooter />
      </>
    )
  }

  return (
    <>
      <SiteHeader page="merch" />
      <main id="main" tabIndex={-1} className="mc">
        <div className="mc-product">
          {/* ---------- la felpa ---------- */}
          <section className="mc-gallery" aria-label={tr({ it: 'La felpa in 3D', en: 'The hoodie in 3D' })}>
            {MODELLO_3D ? (
              <Suspense fallback={<HoodieFlat color={COLORI[mostra]?.hex} />}>
                <Hoodie3D colore={mostra} fallbackColor={COLORI[mostra]?.hex} />
              </Suspense>
            ) : (
              <HoodieFlat color={COLORI[mostra]?.hex} />
            )}
            {scelta && step !== 'done' && (
              <p className="mc-gallery__tag" aria-hidden="true">
                <span className="display">N°</span>
                <Flap value={pad(scelta.n)} from="00" intro charset={CIFRE} stagger={90} />
                <span>{label(scelta)}</span>
              </p>
            )}
          </section>

          {/* ---------- scelta, dati, ricevuta ---------- */}
          <div className="mc-panel">
            <header className="mc-head">
              <p className="mc-eyebrow">{tr({ it: 'GMI Torino · Merch', en: 'GMI Torino · Merch' })}</p>
              <h1 className="mc-title display">{tr({ it: 'Felpa GMI Torino', en: 'GMI Torino hoodie' })}</h1>
              <p className="mc-price">
                <strong className={data?.prezzo ? '' : 'is-soon'}>{prezzo}</strong>
                <span>{tr({ it: 'si paga alla consegna', en: 'pay on delivery' })}</span>
              </p>
              <p className="mc-lede">
                {tr({
                  it: `${totale === 30 ? 'Trenta' : totale} felpe numerate, dalla 01 alla ${pad(totale)}. Ogni numero ha un colore e una taglia, ed esiste una volta sola.`,
                  en: `${totale === 30 ? 'Thirty' : totale} numbered hoodies, 01 to ${pad(totale)}. Each number has one colour and one size, and exists only once.`,
                })}
              </p>
              <div className="mc-stock" aria-live="polite">
                <p>
                  {!data
                    ? tr({ it: 'Carico le felpe…', en: 'Loading the hoodies…' })
                    : soldOut
                      ? tr({ it: `Tutte e ${totale} hanno un proprietario`, en: `All ${totale} have an owner` })
                      : tr({
                          it: `${libere.length + inAttesa.length} di ${totale} ancora ${libere.length + inAttesa.length === 1 ? 'disponibile' : 'disponibili'}`,
                          en: `${libere.length + inAttesa.length} of ${totale} still available`,
                        })}
                </p>
                <span className="mc-stock__bar" aria-hidden="true">
                  <i style={{ transform: `scaleX(${data ? prese / totale : 0})` }} />
                </span>
              </div>
            </header>

            {data?.demo && (
              <p className="mc-note mc-note--demo" role="note">
                {tr({
                  it: 'Prova: il foglio Google non è collegato. Felpe di esempio, le prenotazioni non vengono salvate.',
                  en: 'Test mode: the Google Sheet is not connected. Sample hoodies, bookings are not saved.',
                })}
              </p>
            )}

            {mine.length > 0 && step === 'choose' && (
              <div className="mc-mine">
                <p>{tr({ it: 'Hai già prenotato da questo telefono:', en: 'You already booked from this device:' })}</p>
                {mine.map((o) => (
                  <button
                    key={o.codice}
                    type="button"
                    className="mc-link"
                    onClick={() => {
                      setReceipt(o)
                      setStep('done')
                      goTo('mc-ricevuta')
                    }}
                  >
                    {o.codice} · {o.felpe.map((f) => `N° ${pad(f.n)}`).join(', ')}
                  </button>
                ))}
              </div>
            )}

            {/* ---------- 1. scelta ---------- */}
            {step === 'choose' && (
              <section id="mc-scegli" className="mc-choose" aria-label={tr({ it: 'Scegli la tua felpa', en: 'Choose your hoodie' })}>
                {error && !data && (
                  <p className="mc-msg" role="alert">
                    {tr({ it: 'Non riusciamo a caricare le felpe.', en: 'We cannot load the hoodies.' })}{' '}
                    <button type="button" className="mc-link" onClick={load}>
                      {tr({ it: 'Riprova', en: 'Retry' })}
                    </button>
                  </p>
                )}

                {soldOut ? (
                  <div className="mc-soldout" role="status">
                    <h2 className="mc-h2 display">{tr({ it: `Sono finite tutte e ${totale}`, en: `All ${totale} are gone` })}</h2>
                    <p>
                      {tr({
                        it: 'Ogni numero ha già il suo proprietario: non ci sono più felpe da prenotare.',
                        en: 'Every number already has its owner: there are no hoodies left to book.',
                      })}
                    </p>
                  </div>
                ) : (
                  <>
                    {quasi && (
                      <p className="mc-msg mc-msg--soft" role="status">
                        {tr({
                          it: `Le ultime le stanno prenotando adesso. Se qualcuno non conclude, tornano libere entro ${Math.ceil(durata / 60)} minuti.`,
                          en: `The last ones are being booked right now. If someone doesn’t finish, they free up within ${Math.ceil(durata / 60)} minutes.`,
                        })}
                      </p>
                    )}

                    <fieldset className="mc-field">
                      <legend className="mc-field__label">
                        <span>{tr({ it: 'Colore', en: 'Colour' })}</span>
                        <span>{tr(COLORI[colore])}</span>
                      </legend>
                      <div className="mc-colors">
                        {colori.map((k) => {
                          const n = conta((f) => f.colore === k)
                          return (
                            <label key={k} className={`mc-color${n === 0 && data ? ' is-out' : ''}`}>
                              <input type="radio" name="colore" value={k} checked={colore === k} onChange={() => chooseColore(k)} />
                              <span className="mc-color__dot" style={{ background: COLORI[k].hex }} aria-hidden="true" />
                              <span className="mc-color__name">{tr(COLORI[k])}</span>
                              <span className="mc-color__n">
                                {!data ? '' : n === 0 ? tr({ it: 'finite', en: 'sold out' }) : tr({ it: `${n} ${n === 1 ? 'libera' : 'libere'}`, en: `${n} left` })}
                              </span>
                            </label>
                          )
                        })}
                      </div>
                    </fieldset>

                    <fieldset className="mc-field">
                      <legend className="mc-field__label">
                        <span>{tr({ it: 'Taglia', en: 'Size' })}</span>
                        <span>{taglia || tr({ it: 'tutte', en: 'all' })}</span>
                      </legend>
                      <div className="mc-sizes">
                        {taglie.map((s) => {
                          const n = conta((f) => f.colore === colore && f.taglia === s)
                          return (
                            <label key={s} className={`mc-size${n === 0 && data ? ' is-out' : ''}`}>
                              <input
                                type="radio"
                                name="taglia"
                                value={s}
                                checked={taglia === s}
                                onChange={() => chooseTaglia(s)}
                                aria-label={`${s}${data ? `, ${n === 0 ? tr({ it: 'finita in questo colore', en: 'sold out in this colour' }) : tr({ it: `${n} ${n === 1 ? 'libera' : 'libere'}`, en: `${n} left` })}` : ''}`}
                              />
                              <span>{s}</span>
                            </label>
                          )
                        })}
                      </div>
                    </fieldset>
                  </>
                )}

                {/* le felpe numerate: tutte, con quelle del colore e della taglia scelti in evidenza */}
                <fieldset className="mc-field">
                  <legend className="mc-field__label">
                    <span>{tr({ it: 'Numero', en: 'Number' })}</span>
                    <span>
                      {!data || soldOut
                        ? ''
                        : liberiQui
                          ? tr({
                              it: `${liberiQui} ${nomeColore(colore, liberiQui)} ${liberiQui === 1 ? 'libera' : 'libere'}${taglia ? ` in ${taglia}` : ''}`,
                              en: `${liberiQui} ${nomeColore(colore)} left${taglia ? ` in ${taglia}` : ''}`,
                            })
                          : ''}
                    </span>
                  </legend>

                  {vuoto && (
                    <div className="mc-empty" role="status">
                      <p>{vuoto.testo}</p>
                      {vuoto.azione && (
                        <button type="button" className="mc-link" onClick={vuoto.azione[1]}>
                          {vuoto.azione[0]} <span aria-hidden="true">→</span>
                        </button>
                      )}
                    </div>
                  )}

                  <div ref={gridRef} className={`mc-grid${!data ? ' is-loading' : gridFx === 'wait' ? ' is-pre' : gridFx === 'play' ? ' is-intro' : ''}`}>
                    {(data ? felpe : Array.from({ length: 30 }, (_, i) => ({ n: i + 1 }))).map((f, i) => {
                      if (!data) return <span key={f.n} className="mc-num is-skeleton" aria-hidden="true" />
                      const st = statoDi(f)
                      const match = f.colore === colore && (!taglia || f.taglia === taglia)
                      return (
                        <label
                          key={f.n}
                          className={`mc-num is-${st}${match ? '' : ' is-dim'}${sel === f.n ? ' is-on' : ''}`}
                          style={{ '--c': COLORI[f.colore]?.hex ?? 'transparent', '--i': i }}
                          title={st === 'attesa' ? tr({ it: 'Qualcuno la sta prenotando', en: 'Someone is booking it' }) : undefined}
                        >
                          <input type="radio" name="numero" value={f.n} checked={sel === f.n} disabled={st !== 'libera'} onChange={() => pick(f)} aria-label={cellLabel(f, st)} />
                          <span className="mc-num__n">{pad(f.n)}</span>
                          <span className="mc-num__s">{st === 'no' ? '–' : f.taglia}</span>
                          {st === 'attesa' && <Clock />}
                        </label>
                      )
                    })}
                  </div>
                  <p className="mc-legend" aria-hidden="true">
                    <span>
                      <i className="lg-free" />
                      {tr({ it: 'Libera', en: 'Available' })}
                    </span>
                    <span>
                      <i className="lg-on" />
                      {tr({ it: 'Scelta', en: 'Selected' })}
                    </span>
                    <span>
                      <i className="lg-wait" />
                      {tr({ it: 'In prenotazione', en: 'Being booked' })}
                    </span>
                    <span>
                      <i className="lg-taken" />
                      {tr({ it: 'Presa', en: 'Taken' })}
                    </span>
                  </p>
                </fieldset>

                {msg && (
                  <p className="mc-msg" role="alert">
                    {msg}
                  </p>
                )}

                {!soldOut && (
                  <div ref={ctaRef} className="mc-cta">
                    <button type="button" className="mc-btn mc-btn--primary" onClick={startBooking} disabled={!scelta || holding || (data && !data.aperta)}>
                      {scelta && data?.aperta && <span key={scelta.n} className="mc-btn__shine" aria-hidden="true" />}
                      {data && !data.aperta
                        ? tr({ it: 'Prenotazioni chiuse', en: 'Bookings closed' })
                        : holding
                          ? tr({ it: 'Un attimo…', en: 'One moment…' })
                          : scelta
                            ? tr({ it: `Prenota il N° ${pad(scelta.n)}`, en: `Book N° ${pad(scelta.n)}` })
                            : tr({ it: 'Scegli un numero', en: 'Pick a number' })}
                    </button>
                    <p className="mc-cta__note">
                      {data && !data.aperta
                        ? tr({ it: 'Le prenotazioni riaprono presto, in sha Allah.', en: 'Bookings will reopen soon, in sha Allah.' })
                        : tr({
                            it: `Il numero resta tuo per ${Math.round(durata / 60)} minuti mentre lasci nome ed email. Una felpa per prenotazione.`,
                            en: `The number stays yours for ${Math.round(durata / 60)} minutes while you enter your name and email. One hoodie per booking.`,
                          })}
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* ---------- 2. dati ---------- */}
            {step === 'details' && scelta && (
              <section id="mc-dati" className="mc-details" aria-labelledby="mc-details-title">
                {hold && (
                  <div className={`mc-timer${left <= 60 ? ' is-low' : ''}${expired ? ' is-over' : ''}`}>
                    <p>
                      {expired ? (
                        tr({ it: 'Tempo scaduto', en: 'Time is up' })
                      ) : (
                        <>
                          {tr({ it: `Teniamo il N° ${pad(scelta.n)} per te`, en: `We are holding N° ${pad(scelta.n)} for you` })}
                          <strong role="timer" aria-label={tr({ it: `${Math.ceil(left / 60)} minuti rimasti`, en: `${Math.ceil(left / 60)} minutes left` })}>
                            <Flap value={String(Math.floor(left / 60))} charset={CIFRE} steps={1} />
                            <span aria-hidden="true">:</span>
                            <Flap value={pad(left % 60)} charset={CIFRE} steps={1} stagger={0} />
                          </strong>
                        </>
                      )}
                    </p>
                    <span className="mc-timer__bar" aria-hidden="true">
                      <i style={{ transform: `scaleX(${Math.min(1, left / durata)})` }} />
                    </span>
                  </div>
                )}
                {expired && (
                  <div className="mc-msg mc-msg--soft" role="status">
                    <p>
                      {tr({
                        it: `Il N° ${pad(scelta.n)} è di nuovo prenotabile da tutti. Se nessuno l’ha preso, puoi ancora completare la prenotazione.`,
                        en: `N° ${pad(scelta.n)} can be booked by anyone again. If nobody has taken it, you can still complete your booking.`,
                      })}
                    </p>
                    <button type="button" className="mc-link" onClick={holdAgain} disabled={holding}>
                      {tr({ it: `Tienilo altri ${Math.round(durata / 60)} minuti`, en: `Hold it for ${Math.round(durata / 60)} more minutes` })}
                    </button>
                  </div>
                )}

                <h2 id="mc-details-title" className="mc-h2 display">
                  {tr({ it: 'I tuoi dati', en: 'Your details' })}
                </h2>
                <div className="mc-line">
                  <span className="mc-line__dot" style={{ background: COLORI[scelta.colore]?.hex }} aria-hidden="true" />
                  <span className="mc-line__what">
                    <strong className="display">N° {pad(scelta.n)}</strong>
                    <span>{label(scelta)}</span>
                  </span>
                  <span className="mc-line__price">{prezzo}</span>
                  <button type="button" className="mc-link" onClick={backToChoose}>
                    {tr({ it: 'Cambia', en: 'Change' })}
                  </button>
                </div>

                <form className="mc-form" onSubmit={submit}>
                  <div className="mc-row">
                    <label>
                      <span>{tr({ it: 'Nome', en: 'First name' })}</span>
                      <input required autoComplete="given-name" enterKeyHint="next" maxLength={60} {...field('nome')} />
                    </label>
                    <label>
                      <span>{tr({ it: 'Cognome', en: 'Surname' })}</span>
                      <input required autoComplete="family-name" enterKeyHint="next" maxLength={60} {...field('cognome')} />
                    </label>
                  </div>
                  <label>
                    <span>Email</span>
                    <input required type="email" inputMode="email" autoComplete="email" enterKeyHint="next" maxLength={120} spellCheck={false} {...field('email')} />
                    <small>{tr({ it: 'Qui arriva la ricevuta con il codice della prenotazione.', en: 'Your receipt with the booking code is sent here.' })}</small>
                  </label>
                  <label>
                    <span>
                      {tr({ it: 'Telefono', en: 'Phone' })} <em>{tr({ it: 'facoltativo', en: 'optional' })}</em>
                    </span>
                    <input type="tel" inputMode="tel" autoComplete="tel" enterKeyHint="next" maxLength={30} {...field('telefono')} />
                    <small>{tr({ it: 'Per accordarci sulla consegna.', en: 'To arrange delivery.' })}</small>
                  </label>
                  <label>
                    <span>
                      {tr({ it: 'Note', en: 'Notes' })} <em>{tr({ it: 'facoltative', en: 'optional' })}</em>
                    </span>
                    <textarea rows={2} maxLength={300} {...field('note')} />
                  </label>
                  <label className="mc-check">
                    <input type="checkbox" required checked={form.ok} onChange={(e) => setForm((f) => ({ ...f, ok: e.target.checked }))} />
                    <span>
                      {tr({ it: 'Usate questi dati solo per questa prenotazione. ', en: 'Use these details only for this booking. ' })}
                      <a href="/privacy/#merch" target="_blank" rel="noopener">
                        {tr({ it: 'Privacy', en: 'Privacy' })}
                      </a>
                    </span>
                  </label>
                  {msg && (
                    <p className="mc-msg" role="alert">
                      {msg}
                    </p>
                  )}
                  <button type="submit" className="mc-btn mc-btn--primary" disabled={sending}>
                    {sending ? tr({ it: 'Prenoto…', en: 'Booking…' }) : tr({ it: `Conferma il N° ${pad(scelta.n)}`, en: `Confirm N° ${pad(scelta.n)}` })}
                  </button>
                  <button type="button" className="mc-btn mc-btn--ghost" onClick={backToChoose}>
                    {tr({ it: 'Indietro', en: 'Back' })}
                  </button>
                  {data?.pagamento && (
                    <p className="mc-cta__note">
                      <Pagamento testo={data.pagamento} lang={lang} />
                    </p>
                  )}
                </form>
              </section>
            )}

            {/* ---------- 3. ricevuta ---------- */}
            {step === 'done' && receipt && (
              <section id="mc-ricevuta" className="mc-receipt" aria-labelledby="mc-receipt-title">
                {receipt.demo && <p className="mc-note mc-note--demo">{tr({ it: 'Prova: questa prenotazione non è stata salvata.', en: 'Test mode: this booking was not saved.' })}</p>}
                <span className="mc-receipt__check">
                  <Check />
                  <span className="mc-sparks" aria-hidden="true">
                    {Array.from({ length: 10 }, (_, k) => (
                      <i key={k} style={{ '--a': `${k * 36}deg` }} />
                    ))}
                  </span>
                </span>
                <h2 id="mc-receipt-title" className="mc-h2 display">
                  {tr({ it: 'Prenotazione confermata', en: 'Booking confirmed' })}
                </h2>
                <div className="mc-code">
                  <span>{tr({ it: 'Codice prenotazione', en: 'Booking code' })}</span>
                  <strong>
                    <span className="sr-only">{receipt.codice}</span>
                    <Flap value={String(receipt.codice).toUpperCase()} intro steps={7} delay={420} stagger={65} />
                  </strong>
                </div>
                {receipt.felpe.map((f) => (
                  <div key={f.n} className="mc-line">
                    <span className="mc-line__dot" style={{ background: COLORI[f.colore]?.hex }} aria-hidden="true" />
                    <span className="mc-line__what">
                      <strong className="display">N° {pad(f.n)}</strong>
                      <span>{label(f)}</span>
                    </span>
                    <span className="mc-line__price">{receipt.prezzo ? euro(receipt.prezzo) : tr({ it: 'Prezzo in arrivo', en: 'Price coming soon' })}</span>
                  </div>
                ))}
                {receipt.pagamento && (
                  <p className="mc-receipt__pay">
                    <strong>{tr({ it: 'Come pagare', en: 'How to pay' })}</strong>
                    <Pagamento testo={receipt.pagamento} lang={lang} />
                  </p>
                )}
                <p className="mc-cta__note">
                  {receipt.nome} {receipt.cognome}
                  {receipt.data ? ` · ${new Date(receipt.data).toLocaleString(lang === 'en' ? 'en-GB' : 'it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}` : ''}
                </p>
                <p className="mc-cta__note">
                  {receipt.mail ? (
                    <>
                      {tr({ it: `Ti abbiamo mandato la ricevuta a ${receipt.email}.`, en: `We sent the receipt to ${receipt.email}.` })}{' '}
                      <strong>{tr({ it: 'Se non la trovi, guarda nello spam.', en: 'If you can’t find it, check your spam folder.' })}</strong>
                    </>
                  ) : (
                    tr({ it: 'Salva questa pagina o fai uno screenshot: è la tua ricevuta.', en: 'Save this page or take a screenshot: it is your receipt.' })
                  )}
                  {receipt.contatto ? tr({ it: ` Domande? ${receipt.contatto}`, en: ` Questions? ${receipt.contatto}` }) : ''}
                </p>
                <div className="mc-receipt__actions">
                  <button type="button" className="mc-btn mc-btn--ghost" onClick={() => window.print()}>
                    {tr({ it: 'Salva la ricevuta', en: 'Save the receipt' })}
                  </button>
                  <button
                    type="button"
                    className="mc-btn mc-btn--primary"
                    onClick={() => {
                      setStep('choose')
                      setReceipt(null)
                      goTo('mc-scegli')
                    }}
                  >
                    {tr({ it: 'Torna alle felpe', en: 'Back to the hoodies' })}
                  </button>
                </div>
              </section>
            )}

            {/* ---------- dettagli ---------- */}
            <div className="mc-info">
              <details>
                <summary>{tr({ it: 'La felpa', en: 'The hoodie' })}</summary>
                <ul>
                  <li>{tr({ it: 'Dietro, la stampa grande. Davanti, il logo GMI Torino piccolo, sopra la tasca.', en: 'On the back, the large print. On the front, the small GMI Torino logo above the pocket.' })}</li>
                  <li>
                    {tr({
                      it: `${totale} pezzi numerati, dalla 01 alla ${pad(totale)}: ogni numero esiste una volta sola.`,
                      en: `${totale} numbered pieces, 01 to ${pad(totale)}: each number exists only once.`,
                    })}
                  </li>
                  <li>
                    {tr({
                      it: `Colori: ${colori.map((c) => COLORI[c].it.toLowerCase()).join(' e ')}. Taglie: ${taglie.join(', ')}.`,
                      en: `Colours: ${colori.map((c) => COLORI[c].en.toLowerCase()).join(' and ')}. Sizes: ${taglie.join(', ')}.`,
                    })}
                  </li>
                </ul>
              </details>
              <details>
                <summary>{tr({ it: 'Come funziona', en: 'How it works' })}</summary>
                <ol>
                  <li>{tr({ it: 'Scegli colore, taglia e numero.', en: 'Choose colour, size and number.' })}</li>
                  <li>
                    {tr({
                      it: `Tocca Prenota: il numero resta tuo per ${Math.round(durata / 60)} minuti, il tempo di lasciare nome ed email. Intanto nessun altro può prenderlo.`,
                      en: `Tap Book: the number stays yours for ${Math.round(durata / 60)} minutes, enough to enter your name and email. Meanwhile nobody else can take it.`,
                    })}
                  </li>
                  <li>{tr({ it: 'Ti arriva la mail con il codice della prenotazione.', en: 'You receive an email with your booking code.' })}</li>
                  <li>{data?.pagamento ? <Pagamento testo={data.pagamento} lang={lang} /> : tr({ it: 'Paghi alla consegna.', en: 'You pay on delivery.' })}</li>
                </ol>
              </details>
              {data?.contatto && (
                <details>
                  <summary>{tr({ it: 'Domande', en: 'Questions' })}</summary>
                  <p>
                    {tr({ it: 'Scrivi a ', en: 'Write to ' })}
                    {/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contatto) ? <a href={`mailto:${data.contatto}`}>{data.contatto}</a> : data.contatto}
                  </p>
                </details>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* telefono: la scelta e il pulsante restano sotto il pollice */}
      {step === 'choose' && scelta && !ctaVisible && data?.aperta && (
        <div className="mc-bar" role="region" aria-label={tr({ it: 'La tua scelta', en: 'Your pick' })}>
          <span className="mc-line__dot" style={{ background: COLORI[scelta.colore]?.hex }} aria-hidden="true" />
          <div className="mc-bar__text">
            <strong className="display">N° {pad(scelta.n)}</strong>
            <span>
              {label(scelta)} · {prezzo}
            </span>
          </div>
          <button type="button" className="mc-btn mc-btn--primary" onClick={startBooking} disabled={holding}>
            {holding ? tr({ it: 'Un attimo…', en: 'One moment…' }) : tr({ it: 'Prenota', en: 'Book' })}
          </button>
        </div>
      )}
      <SiteFooter />
    </>
  )
}
