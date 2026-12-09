import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { t, usePrefs } from '../shared/prefs'
import SiteFooter from '../shared/SiteFooter'
import SiteHeader from '../shared/SiteHeader'
import { scrollToEl } from '../shared/smoothScroll'

// gmitorino.org/merch: le 30 felpe numerate. Si sceglie il numero (ognuno ha il suo colore e la sua taglia),
// si lasciano i dati e si prenota; si paga dopo. Felpe e prenotazioni stanno nel foglio Google (api/merch.js).
import HoodieFlat from './HoodieFlat.jsx'

// La felpa 3D (Hoodie3D.jsx, three.js, modello in public/merch/felpa.glb). Con MODELLO_3D = false, o se il telefono
// non regge il 3D, resta la felpa disegnata (HoodieFlat), con lo stesso colore e la stessa stampa.
const MODELLO_3D = true
const Hoodie3D = lazy(() => import('./Hoodie3D.jsx')) // three.js solo su questa pagina, dopo il resto

const COLORI = {
  Nera: { it: 'Nera', en: 'Black', hex: '#1b1718', pl: 'nere' },
  Granata: { it: 'Granata', en: 'Maroon', hex: '#7a1424', pl: 'granata' },
}

// la felpa disegnata (icona dei numeri rimasti): cappuccio, maniche, tasca
function HoodieIcon({ color }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path
        d="M24 7.5c2.6-3.3 13.4-3.3 16 0l2.2 4.4 9.4 4.2c3.9 1.8 5.6 4.6 6.4 8.7l3 15.2-7.4 2.1-4-12.6V58H14.4V29.5l-4 12.6L3 40l3-15.2c.8-4.1 2.5-6.9 6.4-8.7l9.4-4.2z"
        fill={color}
        stroke="var(--hood-edge)"
        strokeWidth="1.2"
      />
      <path d="M25.5 11.5c3.4 5.4 9.6 5.4 13 0" fill="none" stroke="rgba(255,255,255,.28)" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M23 44h18l-2.5 7h-13z" fill="rgba(255,255,255,.1)" />
    </svg>
  )
}
const TAGLIE = ['S', 'M', 'L', 'XL']
const MIE = 'gmi-merch' // le prenotazioni fatte da questo telefono (la ricevuta resta anche senza rete)

const pad = (n) => String(n).padStart(2, '0')
const euro = (v) => `${String(v).replace('.', ',')} €`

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

export default function MerchPage() {
  const { lang } = usePrefs()
  const tr = (v) => t(v, lang)
  const [data, setData] = useState(null)
  const [error, setError] = useState(false)
  const [colore, setColore] = useState('Nera')
  const [taglia, setTaglia] = useState('')
  const [sel, setSel] = useState(null) // il numero scelto: una sola felpa per prenotazione
  const [step, setStep] = useState('choose') // choose | details | done
  const [form, setForm] = useState({ nome: '', cognome: '', email: '', telefono: '', note: '', ok: false })
  const [sending, setSending] = useState(false)
  const [msg, setMsg] = useState('')
  const [receipt, setReceipt] = useState(null)
  const [mine, setMine] = useState(readMine)
  const detailsRef = useRef(null)
  const receiptRef = useRef(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/merch', { headers: { Accept: 'application/json' } })
      if (!r.ok) throw new Error(String(r.status))
      const d = await r.json()
      setData(d)
      setError(false)
      // la felpa scelta, se nel frattempo l'ha presa qualcun altro, esce dalla scelta
      setSel((s) => (s && d.felpe.find((f) => f.n === s)?.stato === 'libera' ? s : null))
    } catch {
      setError(true)
    }
  }, [])

  // numeri presi sempre aggiornati: si rilegge ogni 20 s finché si sceglie (solo con la pagina in vista)
  useEffect(() => {
    load()
    const id = setInterval(() => !document.hidden && step === 'choose' && load(), 20000)
    return () => clearInterval(id)
  }, [load, step])

  const felpe = data?.felpe ?? []
  const free = felpe.filter((f) => f.stato === 'libera').length
  const scelta = felpe.find((f) => f.n === sel) ?? null
  // le felpe libere del colore scelto e, se c'è, della taglia scelta
  const shown = useMemo(() => felpe.filter((f) => f.stato === 'libera' && f.colore === colore && (!taglia || f.taglia === taglia)), [felpe, colore, taglia])
  const freeFor = useMemo(() => {
    const count = (fn) => felpe.filter((f) => f.stato === 'libera' && fn(f)).length
    return {
      colore: (c) => count((f) => f.colore === c),
      taglia: (s) => count((f) => f.taglia === s && f.colore === colore),
      altroColore: (s) => count((f) => f.taglia === s && f.colore !== colore),
    }
  }, [felpe, colore])
  const altro = Object.keys(COLORI).find((c) => c !== colore)
  const soldOut = data && free === 0

  // all'apertura, se il colore di partenza è finito, si parte dall'altro
  const primo = useRef(true)
  useEffect(() => {
    if (!data || !primo.current) return
    primo.current = false
    if (!freeFor.colore(colore) && freeFor.colore(altro)) setColore(altro)
  }, [data, freeFor, colore, altro])

  // una felpa per prenotazione: toccarne un'altra cambia la scelta, toccare la stessa la toglie
  const toggle = (f) => {
    if (f.stato !== 'libera') return
    setMsg('')
    setSel((s) => (s === f.n ? null : f.n))
  }

  const backToChoose = () => {
    setStep('choose')
    setMsg('')
    requestAnimationFrame(() => scrollToEl(document.getElementById('scegli')))
  }

  const goDetails = () => {
    setStep('details')
    setMsg('')
    requestAnimationFrame(() => scrollToEl(detailsRef.current))
  }

  const submit = async (e) => {
    e.preventDefault()
    if (sending) return
    setSending(true)
    setMsg('')
    try {
      const r = await fetch('/api/merch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ felpe: [sel], nome: form.nome, cognome: form.cognome, email: form.email, telefono: form.telefono, note: form.note }),
      })
      const d = await r.json().catch(() => ({ ok: false, errore: 'rete' }))
      if (d.ok) {
        const order = { ...d, nome: form.nome, cognome: form.cognome, email: form.email }
        if (!d.demo) {
          saveMine(order)
          setMine(readMine())
        }
        setReceipt(order)
        setStep('done')
        setSel(null)
        load()
        requestAnimationFrame(() => scrollToEl(receiptRef.current))
        return
      }
      const errors = {
        prese: {
          it: `Qualcuno ha appena preso il numero ${pad(sel)}. Scegline un altro.`,
          en: `Someone just took number ${pad(sel)}. Please pick another one.`,
        },
        chiusa: { it: 'Le prenotazioni sono chiuse in questo momento.', en: 'Bookings are closed right now.' },
        troppe: { it: 'Si può prenotare una felpa per volta.', en: 'You can book one hoodie at a time.' },
        dati: { it: 'Controlla nome, cognome ed email.', en: 'Please check name, surname and email.' },
        'troppe-richieste': { it: 'Troppe prenotazioni di fila: riprova fra qualche minuto.', en: 'Too many bookings in a row: try again in a few minutes.' },
      }
      setMsg(tr(errors[d.errore] || { it: 'Non siamo riusciti a prenotare. Riprova fra poco.', en: 'We could not complete the booking. Please try again shortly.' }))
      if (d.errore === 'prese') {
        await load()
        setStep('choose')
      }
    } catch {
      setMsg(tr({ it: 'Connessione assente: riprova.', en: 'No connection: please try again.' }))
    } finally {
      setSending(false)
    }
  }

  const field = (k) => ({ value: form[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) })
  const label = (f) => `${tr(COLORI[f.colore] ?? { it: f.colore, en: f.colore })} · ${f.taglia}`

  return (
    <>
      <SiteHeader page="merch" />
      <main id="main" tabIndex={-1} className="mc">
        <section className="mc-stage" aria-label={tr({ it: 'La felpa in 3D', en: 'The hoodie in 3D' })}>
          {MODELLO_3D ? (
            <Suspense fallback={<HoodieFlat color={COLORI[scelta?.colore ?? colore]?.hex} />}>
              <Hoodie3D colore={scelta?.colore ?? colore} fallbackColor={COLORI[scelta?.colore ?? colore]?.hex} />
            </Suspense>
          ) : (
            <HoodieFlat color={COLORI[scelta?.colore ?? colore]?.hex} />
          )}
          <p className="mc-stage__tag" aria-live="polite">
            {scelta ? (
              <>
                <span className="display">{pad(scelta.n)}</span>/30 · {label(scelta)}
              </>
            ) : (
              <>
                {tr(COLORI[colore])} · <span className="display">30</span> {tr({ it: 'numerate', en: 'numbered' })}
              </>
            )}
          </p>
        </section>

        <header className="mc-hero">
          <p className="mc-kicker">{tr({ it: 'Merch · edizione numerata', en: 'Merch · numbered edition' })}</p>
          <h1 className="mc-title display">{tr({ it: 'Felpa GMI Torino', en: 'GMI Torino hoodie' })}</h1>
          <p className="mc-lede">
            {tr({
              it: 'Ne esistono 30, numerate da 01 a 30. Ogni numero ha il suo colore e la sua taglia: quando qualcuno lo prende, non torna più.',
              en: 'There are 30 of them, numbered 01 to 30. Each number has its own colour and size: once someone takes it, it is gone.',
            })}
          </p>
          <div className="mc-facts">
            <p>
              <span>{tr({ it: 'Prezzo', en: 'Price' })}</span>
              <strong>{data?.prezzo ? euro(data.prezzo) : tr({ it: 'In arrivo', en: 'Coming soon' })}</strong>
            </p>
            <p>
              <span>{tr({ it: 'Rimaste', en: 'Left' })}</span>
              <strong>{data ? `${free} / ${felpe.length}` : '…'}</strong>
            </p>
            <p>
              <span>{tr({ it: 'Si paga', en: 'You pay' })}</span>
              <strong>{tr({ it: 'Alla consegna', en: 'On delivery' })}</strong>
            </p>
          </div>
        </header>

        {data?.demo && (
          <p className="mc-demo" role="note">
            {tr({
              it: 'Anteprima: il foglio Google non è collegato. Felpe di esempio, le prenotazioni non vengono salvate.',
              en: 'Preview: the Google Sheet is not connected. Sample hoodies, bookings are not saved.',
            })}
          </p>
        )}

        {mine.length > 0 && step !== 'done' && (
          <section className="mc-mine" aria-label={tr({ it: 'Le tue prenotazioni', en: 'Your bookings' })}>
            <p className="mc-label">{tr({ it: 'Le tue prenotazioni', en: 'Your bookings' })}</p>
            {mine.map((o) => (
              <button
                key={o.codice}
                type="button"
                className="mc-mine__row"
                onClick={() => {
                  setReceipt(o)
                  setStep('done')
                  requestAnimationFrame(() => scrollToEl(receiptRef.current))
                }}
              >
                <strong>{o.codice}</strong>
                <span>{o.felpe.map((f) => `N° ${f.n}`).join(' · ')}</span>
                <span aria-hidden="true">→</span>
              </button>
            ))}
          </section>
        )}

        {step !== 'done' && soldOut && (
          <section id="scegli" className="mc-soldout" aria-labelledby="mc-soldout-title">
            <h2 id="mc-soldout-title" className="mc-h2">
              {tr({ it: 'Sono finite tutte e 30', en: 'All 30 are gone' })}
            </h2>
            <p>
              {tr({
                it: 'Ogni numero ha già il suo proprietario: non ci sono più felpe da prenotare.',
                en: 'Every number already has its owner: there are no hoodies left to book.',
              })}
            </p>
          </section>
        )}

        {step !== 'done' && !soldOut && (
          <section id="scegli" className="mc-choose" aria-labelledby="mc-choose-title">
            <h2 id="mc-choose-title" className="sr-only">
              {tr({ it: 'Scegli la tua felpa', en: 'Choose your hoodie' })}
            </h2>

            <div className="mc-pick" role="radiogroup" aria-label={tr({ it: 'Colore', en: 'Colour' })}>
              {Object.entries(COLORI).map(([k, c]) => {
                const n = data ? freeFor.colore(k) : null
                return (
                  <button key={k} type="button" role="radio" aria-checked={colore === k} className={n === 0 ? 'is-empty' : ''} onClick={() => setColore(k)}>
                    <i style={{ background: c.hex }} aria-hidden="true" />
                    <span>{tr(c)}</span>
                    <small>{n ?? ''}</small>
                  </button>
                )
              })}
            </div>

            <div className="mc-pick mc-pick--size" role="radiogroup" aria-label={tr({ it: 'Taglia', en: 'Size' })}>
              {TAGLIE.map((s) => {
                const n = data ? freeFor.taglia(s) : null
                return (
                  <button key={s} type="button" role="radio" aria-checked={taglia === s} className={n === 0 ? 'is-empty' : ''} onClick={() => setTaglia(taglia === s ? '' : s)}>
                    <span>{s}</span>
                    <small>{n ?? ''}</small>
                  </button>
                )
              })}
            </div>

            {!data && !error && <div className="mc-left mc-left--loading" aria-hidden="true" />}
            {error && !data && (
              <p className="mc-msg">
                {tr({ it: 'Non riusciamo a caricare le felpe. Riprova fra poco.', en: 'We cannot load the hoodies. Please try again shortly.' })}{' '}
                <button type="button" className="mc-link" onClick={load}>
                  {tr({ it: 'Riprova', en: 'Retry' })}
                </button>
              </p>
            )}

            {data && shown.length > 0 && (
              <>
                <p className="mc-left__head">
                  {tr({
                    it: `${shown.length === 1 ? 'Rimane' : 'Rimangono'} ${shown.length} ${shown.length === 1 ? `felpa ${COLORI[colore].it.toLowerCase()}` : `felpe ${COLORI[colore].pl}`}${taglia ? ` in taglia ${taglia}` : ''}`,
                    en: `${shown.length} ${COLORI[colore].en.toLowerCase()} ${shown.length === 1 ? 'hoodie' : 'hoodies'} left${taglia ? ` in size ${taglia}` : ''}`,
                  })}
                  <small>{tr({ it: 'Una felpa per prenotazione: tocca il numero che vuoi.', en: 'One hoodie per booking: tap the number you want.' })}</small>
                </p>
                <ul className="mc-left">
                  {shown.map((f) => {
                    const on = sel === f.n
                    return (
                      <li key={f.n}>
                        <button
                          type="button"
                          className={`mc-hood${on ? ' is-on' : ''}`}
                          aria-pressed={on}
                          aria-label={`${tr({ it: 'Felpa numero', en: 'Hoodie number' })} ${f.n} ${tr({ it: 'di 30', en: 'of 30' })}, ${label(f)}`}
                          onClick={() => toggle(f)}
                        >
                          <HoodieIcon color={COLORI[f.colore]?.hex} />
                          <span className="mc-hood__n">
                            <b className="display">{pad(f.n)}</b>/30
                          </span>
                          {!taglia && <small>{f.taglia}</small>}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}

            {/* finite: il colore, la taglia in questo colore, la taglia in tutti e due i colori */}
            {data && shown.length === 0 && (
              <div className="mc-empty" role="status">
                <p>
                  {!freeFor.colore(colore)
                    ? tr({ it: `Le felpe ${COLORI[colore].pl} sono finite.`, en: `The ${COLORI[colore].en.toLowerCase()} hoodies are sold out.` })
                    : freeFor.altroColore(taglia)
                      ? tr({ it: `La taglia ${taglia} ${COLORI[colore].it.toLowerCase()} è finita.`, en: `Size ${taglia} in ${COLORI[colore].en.toLowerCase()} is sold out.` })
                      : tr({ it: `La taglia ${taglia} è finita, in tutti e due i colori.`, en: `Size ${taglia} is sold out in both colours.` })}
                </p>
                {!freeFor.colore(colore) ? (
                  <button type="button" className="mc-link" onClick={() => setColore(altro)}>
                    {tr({
                      it: `${freeFor.colore(altro) === 1 ? 'Resta 1 felpa' : `Restano ${freeFor.colore(altro)} felpe`} ${freeFor.colore(altro) === 1 ? COLORI[altro].it.toLowerCase() : COLORI[altro].pl}`,
                      en: `${freeFor.colore(altro)} ${COLORI[altro].en.toLowerCase()} left`,
                    })}{' '}
                    →
                  </button>
                ) : freeFor.altroColore(taglia) ? (
                  <button type="button" className="mc-link" onClick={() => setColore(altro)}>
                    {tr({
                      it: `In taglia ${taglia} ${freeFor.altroColore(taglia) === 1 ? 'resta 1 felpa' : `restano ${freeFor.altroColore(taglia)} felpe`} ${freeFor.altroColore(taglia) === 1 ? COLORI[altro].it.toLowerCase() : COLORI[altro].pl}`,
                      en: `${freeFor.altroColore(taglia)} ${COLORI[altro].en.toLowerCase()} left in size ${taglia}`,
                    })}{' '}
                    →
                  </button>
                ) : (
                  <button type="button" className="mc-link" onClick={() => setTaglia('')}>
                    {tr({ it: 'Guarda le altre taglie', en: 'See the other sizes' })} →
                  </button>
                )}
              </div>
            )}

            {data && !data.aperta && (
              <p className="mc-msg">{tr({ it: 'Le prenotazioni sono chiuse in questo momento.', en: 'Bookings are closed right now.' })}</p>
            )}
            {msg && step === 'choose' && (
              <p className="mc-msg" role="alert">
                {msg}
              </p>
            )}
          </section>
        )}

        {/* le 30 felpe tutte insieme: si vede subito che sono poche e numerate, e quali sono già andate */}
        {data && step !== 'done' && (
          <section className="mc-ledger" aria-labelledby="mc-ledger-title">
            <div className="mc-ledger__head">
              <h2 id="mc-ledger-title" className="mc-label">
                {tr({ it: 'Le 30 felpe', en: 'The 30 hoodies' })}
              </h2>
              <p>{tr({ it: `${felpe.length - free} già ${felpe.length - free === 1 ? 'presa' : 'prese'}`, en: `${felpe.length - free} already taken` })}</p>
            </div>
            <ol className="mc-ledger__grid">
              {felpe.map((f) => {
                const taken = f.stato !== 'libera'
                const on = sel === f.n
                return (
                  <li key={f.n}>
                    <button
                      type="button"
                      className={`mc-cell${taken ? ' is-taken' : ''}${on ? ' is-on' : ''}`}
                      style={{ '--c': COLORI[f.colore]?.hex ?? 'transparent' }}
                      aria-disabled={taken || undefined}
                      aria-pressed={on}
                      aria-label={`${f.n}, ${label(f)}, ${taken ? tr({ it: 'già presa', en: 'taken' }) : on ? tr({ it: 'scelta', en: 'selected' }) : tr({ it: 'libera', en: 'available' })}`}
                      onClick={() => {
                        if (taken) return
                        setColore(f.colore)
                        setTaglia(f.taglia)
                        toggle(f)
                      }}
                    >
                      {pad(f.n)}
                    </button>
                  </li>
                )
              })}
            </ol>
            <p className="mc-legend">
              <span>
                <i className="lg-free" aria-hidden="true" />
                {tr({ it: 'Libera', en: 'Available' })}
              </span>
              <span>
                <i className="lg-on" aria-hidden="true" />
                {tr({ it: 'Scelta da te', en: 'Your pick' })}
              </span>
              <span>
                <i className="lg-taken" aria-hidden="true" />
                {tr({ it: 'Già presa', en: 'Taken' })}
              </span>
            </p>
          </section>
        )}

        {step === 'details' && (
          <section ref={detailsRef} className="mc-details" aria-labelledby="mc-details-title">
            <h2 id="mc-details-title" className="mc-h2">
              {tr({ it: 'I tuoi dati', en: 'Your details' })}
            </h2>
            <ul className="mc-summary">
              {scelta && (
                <li>
                  <span className="mc-summary__n display">N° {pad(scelta.n)}</span>
                  <span>
                    <i style={{ background: COLORI[scelta.colore]?.hex }} aria-hidden="true" />
                    {label(scelta)}
                  </span>
                  <button type="button" className="mc-link" onClick={backToChoose}>
                    {tr({ it: 'Cambia', en: 'Change' })}
                  </button>
                </li>
              )}
            </ul>
            <form className="mc-form" onSubmit={submit}>
              <div className="mc-row">
                <label>
                  <span>{tr({ it: 'Nome', en: 'First name' })}</span>
                  <input required autoComplete="given-name" maxLength={60} {...field('nome')} />
                </label>
                <label>
                  <span>{tr({ it: 'Cognome', en: 'Surname' })}</span>
                  <input required autoComplete="family-name" maxLength={60} {...field('cognome')} />
                </label>
              </div>
              <label>
                <span>Email</span>
                <input required type="email" inputMode="email" autoComplete="email" maxLength={120} {...field('email')} />
                <small>{tr({ it: 'Qui arriva la ricevuta con il codice della prenotazione.', en: 'Your receipt with the booking code is sent here.' })}</small>
              </label>
              <label>
                <span>{tr({ it: 'Telefono (facoltativo)', en: 'Phone (optional)' })}</span>
                <input type="tel" inputMode="tel" autoComplete="tel" maxLength={30} {...field('telefono')} />
                <small>{tr({ it: 'Per accordarci sulla consegna.', en: 'To arrange delivery.' })}</small>
              </label>
              <label>
                <span>{tr({ it: 'Note (facoltative)', en: 'Notes (optional)' })}</span>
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
              <div className="mc-actions">
                <button type="button" className="btn btn--ghost" onClick={backToChoose}>
                  {tr({ it: 'Indietro', en: 'Back' })}
                </button>
                <button type="submit" className="btn btn--primary" disabled={sending || !scelta}>
                  {sending ? tr({ it: 'Prenoto…', en: 'Booking…' }) : tr({ it: `Prenota la N° ${scelta ? pad(scelta.n) : ''}`, en: `Book N° ${scelta ? pad(scelta.n) : ''}` })}
                </button>
              </div>
              {data?.pagamento && <p className="mc-pay">{data.pagamento}</p>}
            </form>
          </section>
        )}

        {step === 'done' && receipt && (
          <section ref={receiptRef} className="mc-receipt" aria-labelledby="mc-receipt-title">
            {receipt.demo && (
              <p className="mc-demo">{tr({ it: 'Anteprima: questa prenotazione non è stata salvata.', en: 'Preview: this booking was not saved.' })}</p>
            )}
            <p className="mc-label">{tr({ it: 'Ricevuta', en: 'Receipt' })}</p>
            <h2 id="mc-receipt-title" className="mc-title mc-title--sm display">
              {tr({ it: 'Prenotazione confermata', en: 'Booking confirmed' })}
            </h2>
            <div className="mc-code">
              <span>{tr({ it: 'Codice prenotazione', en: 'Booking code' })}</span>
              <strong>{receipt.codice}</strong>
            </div>
            <ul className="mc-summary">
              {receipt.felpe.map((f) => (
                <li key={f.n}>
                  <span className="mc-summary__n display">N° {pad(f.n)}</span>
                  <span>
                    <i style={{ background: COLORI[f.colore]?.hex }} aria-hidden="true" />
                    {label(f)}
                  </span>
                  <span>{receipt.prezzo ? euro(receipt.prezzo) : ''}</span>
                </li>
              ))}
            </ul>
            <p className="mc-total">
              <span>{tr({ it: 'Totale', en: 'Total' })}</span>
              <strong>{receipt.totale ? euro(receipt.totale) : tr({ it: 'Prezzo in arrivo', en: 'Price coming soon' })}</strong>
            </p>
            {receipt.pagamento && (
              <p className="mc-pay">
                <strong>{tr({ it: 'Come pagare: ', en: 'How to pay: ' })}</strong>
                {receipt.pagamento}
              </p>
            )}
            <p className="mc-note">
              {receipt.nome} {receipt.cognome}
              {receipt.data ? ` · ${new Date(receipt.data).toLocaleString(lang === 'en' ? 'en-GB' : 'it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}` : ''}
            </p>
            <p className="mc-note">
              {receipt.mail
                ? tr({ it: `Ti abbiamo mandato la ricevuta a ${receipt.email}.`, en: `We sent the receipt to ${receipt.email}.` })
                : tr({ it: 'Salva questa pagina o fai uno screenshot: è la tua ricevuta.', en: 'Save this page or take a screenshot: it is your receipt.' })}
              {receipt.contatto ? tr({ it: ` Domande? ${receipt.contatto}`, en: ` Questions? ${receipt.contatto}` }) : ''}
            </p>
            <div className="mc-actions">
              <button type="button" className="btn btn--ghost" onClick={() => window.print()}>
                {tr({ it: 'Salva la ricevuta', en: 'Save the receipt' })}
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  setStep('choose')
                  setReceipt(null)
                  requestAnimationFrame(() => scrollToEl(document.getElementById('scegli')))
                }}
              >
                {tr({ it: 'Torna alle felpe', en: 'Back to the hoodies' })}
              </button>
            </div>
          </section>
        )}
      </main>

      {step === 'choose' && scelta && (
        <div className="mc-bar" role="region" aria-label={tr({ it: 'La tua scelta', en: 'Your pick' })}>
          <div className="mc-bar__text">
            <strong>{`N° ${pad(scelta.n)} · ${label(scelta)}`}</strong>
            <span>{data?.prezzo ? euro(data.prezzo) : tr({ it: 'Prezzo in arrivo', en: 'Price coming soon' })}</span>
          </div>
          <button type="button" className="btn btn--primary" onClick={goDetails} disabled={!data?.aperta}>
            {tr({ it: 'Continua', en: 'Continue' })}
          </button>
        </div>
      )}
      <SiteFooter />
    </>
  )
}
