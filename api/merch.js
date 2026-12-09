// Merch GMI Torino (felpe numerate): ponte tra il sito (gmitorino.org/merch) e il foglio Google.
//   GET  /api/merch -> { felpe: [{ n, colore, taglia, stato }], prezzo, aperta, pagamento, contatto, blocco, demo? }
//        stato: 'libera' | 'presa' | 'attesa' (qualcuno la sta prenotando: è bloccata per lui qualche minuto) | 'no'
//   POST /api/merch { azione: 'entra', password }    -> come il GET, e il cookie per le visite dopo
//   POST /api/merch { azione: 'blocca', n, token? }  -> { ok, n, token, secondi }   tiene il numero per chi lo sta prenotando
//   POST /api/merch { azione: 'libera', n, token }   -> { ok }                      lo lascia (indietro, cambio numero, pagina chiusa)
//   POST /api/merch { azione: 'prenota', n, token, nome, cognome, email, telefono, note } -> { ok, codice, ... }
//   Errori: { ok: false, errore: 'password' (401) | 'presa' | 'attesa' (con secondi) | 'chiusa' | 'dati' | 'troppe-richieste' | 'foglio' }
// Una felpa per prenotazione. Il foglio e lo script stanno in google/merch.gs (istruzioni in google/MERCH-ISTRUZIONI.md).
// L'indirizzo dell'app web dello script è in SCRIPT_URL qui sotto (o in MERCH_SCRIPT_URL su Vercel).
// MERCH_SCRIPT_URL=demo: prova senza foglio, con felpe di esempio tenute in memoria (niente viene salvato davvero).
//
// Password: la decide il foglio (scheda Impostazioni, riga Password; vuota = pagina aperta a tutti), qui non c'è.
// Chi la scrive giusta riceve un cookie (solo per /api/merch, non leggibile dalla pagina) che la porta con sé per 30 giorni;
// ogni richiesta la passa allo script, che la confronta con quella del foglio. Cambiata nel foglio: si rimette.
// Nella prova (demo) la password è "prova".

const COLORI = ['Granata', 'Nera']
const TAGLIE = ['S', 'M', 'L', 'XL']
const BLOCCO_SECONDI = 5 * 60
const COOKIE = 'gmi_merch'
const DEMO_PASSWORD = 'prova'

// ---------- prova senza foglio (in memoria, finché il server resta acceso) ----------
const demo = {
  felpe: Array.from({ length: 30 }, (_, i) => ({
    n: i + 1,
    colore: COLORI[i % 2],
    taglia: TAGLIE[i % 4],
    presa: [3, 8, 12, 21, 27].includes(i + 1),
  })),
  blocchi: new Map([[17, { token: 'qualcuno', fino: Date.now() + 3 * 60 * 1000 }]]), // una felpa "in attesa" di esempio
}
const DEMO_INFO = { aperta: true, prezzo: null, pagamento: 'Paghi alla consegna, in contanti o con Satispay.', contatto: 'gmitorino@gmail.com' }

function demoPulisci() {
  const ora = Date.now()
  for (const [n, b] of demo.blocchi) if (b.fino <= ora) demo.blocchi.delete(n)
}
function demoGet() {
  demoPulisci()
  return {
    demo: true,
    ...DEMO_INFO,
    max: 1,
    blocco: BLOCCO_SECONDI,
    felpe: demo.felpe.map(({ n, colore, taglia, presa }) => ({ n, colore, taglia, stato: presa ? 'presa' : demo.blocchi.has(n) ? 'attesa' : 'libera' })),
  }
}
function demoPost(b) {
  demoPulisci()
  const f = demo.felpe.find((x) => x.n === b.n)
  if (!f) return [400, { ok: false, errore: 'dati' }]
  const blocco = demo.blocchi.get(b.n)
  const altro = blocco && blocco.token !== b.token
  if (b.azione === 'libera') {
    if (blocco && !altro) demo.blocchi.delete(b.n)
    return [200, { ok: true }]
  }
  if (f.presa) return [409, { ok: false, errore: 'presa' }]
  if (altro) return [409, { ok: false, errore: 'attesa', secondi: Math.ceil((blocco.fino - Date.now()) / 1000) }]
  if (b.azione === 'blocca') {
    const token = b.token || `prova-${Math.random().toString(36).slice(2, 10)}`
    for (const [n, x] of demo.blocchi) if (x.token === token) demo.blocchi.delete(n) // un numero per volta
    const fino = blocco ? blocco.fino : Date.now() + BLOCCO_SECONDI * 1000
    demo.blocchi.set(b.n, { token, fino })
    return [200, { ok: true, n: b.n, token, secondi: Math.ceil((fino - Date.now()) / 1000), felpa: { n: f.n, colore: f.colore, taglia: f.taglia } }]
  }
  f.presa = true
  demo.blocchi.delete(b.n)
  const felpe = [{ n: f.n, colore: f.colore, taglia: f.taglia }]
  return [200, { ok: true, demo: true, codice: 'GMI-PROVA', data: new Date().toISOString(), felpe, prezzo: null, totale: null, pagamento: DEMO_INFO.pagamento, contatto: DEMO_INFO.contatto, mail: false }]
}

// ---------- comune ----------
function send(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  // mai in cache fuori dal server: le risposte dipendono dalla password di chi chiede
  res.setHeader('Cache-Control', 'private, no-store')
  res.end(JSON.stringify(body))
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body || '{}')
    } catch {
      return {}
    }
  }
  let raw = ''
  for await (const chunk of req) raw += chunk
  try {
    return JSON.parse(raw || '{}')
  } catch {
    return {}
  }
}

// contro i doppi invii e gli scherzi (per istanza): prenotazioni, blocchi e tentativi di password dallo stesso indirizzo in 10 minuti
const recent = new Map()
function tooMany(req, kind, max) {
  const ip = String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim()
  const key = `${kind}:${ip}`
  const now = Date.now()
  const list = (recent.get(key) || []).filter((t) => now - t < 10 * 60 * 1000)
  list.push(now)
  recent.set(key, list)
  return list.length > max
}

const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const tokenOk = (v) => (typeof v === 'string' && /^[\w-]{8,64}$/.test(v) ? v : '')
// come la confronta lo script: senza spazi ai lati e senza maiuscole
const norm = (v) => String(v ?? '').trim().toLowerCase().slice(0, 100)

function readCookie(req) {
  for (const part of String(req.headers?.cookie || '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === COOKIE) {
      try {
        return norm(decodeURIComponent(part.slice(i + 1).trim()))
      } catch {
        return ''
      }
    }
  }
  return ''
}

function setCookie(req, res, value) {
  const https = String(req.headers?.['x-forwarded-proto'] || '').includes('https')
  const base = `Path=/api/merch; HttpOnly; SameSite=Lax${https ? '; Secure' : ''}`
  res.setHeader('Set-Cookie', value ? `${COOKIE}=${encodeURIComponent(value)}; Max-Age=${30 * 24 * 3600}; ${base}` : `${COOKIE}=; Max-Age=0; ${base}`)
}

// app web dello script del foglio "Felpe GMI Torino" (account di Imad); MERCH_SCRIPT_URL su Vercel, se c'è, ha la precedenza
const SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzrXM1WZrH_QgwCQ0BBbLNFiyGZvD2IdTUkDlUQF49Jquql33LtMhu6QaiPXQ8uNIWmWw/exec'

async function script(url, body) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
    redirect: 'follow',
    signal: AbortSignal.timeout(25000),
  })
  return r.json()
}

const status = (d) =>
  d.ok ? 200 : d.errore === 'password' ? 401 : ['presa', 'prese', 'attesa'].includes(d.errore) ? 409 : d.errore === 'chiusa' ? 403 : 400

// Le felpe, per chi ha la password giusta. Con tanti telefoni aperti (ognuno rilegge ogni 15 secondi) il foglio
// si legge al massimo una volta ogni 4 secondi per password: le richieste che arrivano insieme aspettano la stessa risposta.
const letture = new Map() // password -> { t, p }
function leggi(url, pw, fresca = false) {
  if (!url) return Promise.resolve(pw === DEMO_PASSWORD ? [200, demoGet()] : [401, { ok: false, errore: 'password' }])
  const ora = Date.now()
  const c = letture.get(pw)
  if (!fresca && c && ora - c.t < 4000) return c.p
  if (letture.size > 50) letture.clear()
  const p = script(url, { azione: 'leggi', password: pw }).then(
    (d) => {
      if (!d.ok) {
        letture.delete(pw)
        return d.errore === 'password' ? [401, { ok: false, errore: 'password' }] : [502, { ok: false, errore: d.errore || 'foglio' }]
      }
      const { ok: _ok, ...pub } = d
      return [200, { blocco: BLOCCO_SECONDI, ...pub }]
    },
    () => {
      letture.delete(pw)
      return [502, { ok: false, errore: 'foglio' }]
    },
  )
  letture.set(pw, { t: ora, p })
  return p
}

export default async function handler(req, res) {
  const env = process.env.MERCH_SCRIPT_URL
  const url = env === 'demo' ? '' : env || SCRIPT_URL
  const pw = readCookie(req)
  // risposta dallo script: con la password sbagliata (cambiata nel foglio) il cookie vecchio si cancella
  const reply = (st, data) => {
    if (st === 401 && pw) setCookie(req, res, '')
    return send(res, st, data)
  }
  try {
    if (req.method === 'GET') return reply(...(await leggi(url, pw)))

    if (req.method === 'POST') {
      const b = await readBody(req)

      if (b.azione === 'entra') {
        if (tooMany(req, 'entra', 20)) return send(res, 429, { ok: false, errore: 'troppe-richieste' })
        const nuova = norm(b.password)
        if (!nuova) return send(res, 401, { ok: false, errore: 'password' })
        const [st, data] = await leggi(url, nuova, true)
        if (st === 200) setCookie(req, res, nuova)
        return send(res, st, data)
      }

      // la prima versione del sito mandava { felpe: [n] } senza azione
      const azione = ['blocca', 'libera', 'prenota'].includes(b.azione) ? b.azione : 'prenota'
      const lista = Array.isArray(b.felpe) ? b.felpe : []
      if (lista.length > 1) return send(res, 400, { ok: false, errore: 'troppe', max: 1 }) // una felpa per prenotazione
      const n = Number(b.n ?? lista[0])
      if (!Number.isInteger(n) || n < 1 || n > 999) return send(res, 400, { ok: false, errore: 'dati' })
      const token = tokenOk(b.token)
      const fatto = (data) => {
        if (data.ok) letture.clear() // chi rilegge subito dopo vede già il numero tenuto o preso
        return data
      }
      // prova senza foglio: stesse regole, password "prova"
      const prova = (body) => (pw === DEMO_PASSWORD ? send(res, ...demoPost(body)) : reply(401, { ok: false, errore: 'password' }))

      if (azione === 'libera') {
        if (!token) return send(res, 200, { ok: true })
        if (!url) return prova({ azione, n, token })
        return send(res, 200, fatto(await script(url, { azione, n, token, password: pw }).catch(() => ({ ok: false }))))
      }

      if (azione === 'blocca') {
        if (tooMany(req, 'blocca', 40)) return send(res, 429, { ok: false, errore: 'troppe-richieste' })
        if (!url) return prova({ azione, n, token })
        const data = fatto(await script(url, { azione, n, token, password: pw }))
        return reply(status(data), data)
      }

      const order = {
        azione,
        n,
        token,
        nome: clean(b.nome, 60),
        cognome: clean(b.cognome, 60),
        email: clean(b.email, 120).toLowerCase(),
        telefono: clean(b.telefono, 30),
        note: clean(b.note, 300),
      }
      if (!order.nome || !order.cognome || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(order.email)) return send(res, 400, { ok: false, errore: 'dati' })
      if (tooMany(req, 'prenota', 6)) return send(res, 429, { ok: false, errore: 'troppe-richieste' })
      if (!url) return prova(order)
      const data = fatto(await script(url, { ...order, felpe: [n], password: pw }))
      return reply(status(data), data)
    }

    res.setHeader('Allow', 'GET, POST')
    return send(res, 405, { ok: false, errore: 'metodo' })
  } catch {
    return send(res, 502, { ok: false, errore: 'foglio' })
  }
}
