// Merch GMI Torino (felpe numerate): ponte tra il sito (gmitorino.org/merch) e il foglio Google.
//   GET  /api/merch -> { felpe: [{ n, colore, taglia, stato: 'libera'|'presa'|'no' }], prezzo, aperta, pagamento, contatto, demo? }
//   POST /api/merch  { felpe: [n], nome, cognome, email, telefono, note } -> { ok, codice, ... } oppure { ok: false, errore }
// Una felpa per prenotazione: felpe contiene un solo numero.
// Il foglio e lo script stanno in google/merch.gs (istruzioni in google/MERCH-ISTRUZIONI.md).
// L'indirizzo dell'app web dello script è in SCRIPT_URL qui sotto (o in MERCH_SCRIPT_URL su Vercel).
// Senza indirizzo il sito mostra un'anteprima con felpe di esempio e non salva niente (demo: true).

const COLORI = ['Granata', 'Nera']
const TAGLIE = ['S', 'M', 'L', 'XL']

// anteprima senza foglio: stessi segnaposto che lo script mette nel foglio, qualche numero già preso
const DEMO = {
  demo: true,
  aperta: true,
  prezzo: null,
  max: 1,
  pagamento: 'Paghi alla consegna, in contanti o con Satispay.',
  contatto: 'gmitorino@gmail.com',
  felpe: Array.from({ length: 30 }, (_, i) => ({
    n: i + 1,
    colore: COLORI[i % 2],
    taglia: TAGLIE[i % 4],
    stato: [3, 8, 12, 21, 27].includes(i + 1) ? 'presa' : 'libera',
  })),
}

function send(res, status, body, cache = 'no-store') {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', cache)
  res.end(JSON.stringify(body))
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body
  let raw = ''
  for await (const chunk of req) raw += chunk
  try {
    return JSON.parse(raw || '{}')
  } catch {
    return {}
  }
}

// al massimo 6 prenotazioni ogni 10 minuti dallo stesso indirizzo (per istanza: basta contro i doppi invii e gli scherzi)
const recent = new Map()
function tooMany(req) {
  const ip = String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim()
  const now = Date.now()
  const list = (recent.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000)
  list.push(now)
  recent.set(ip, list)
  return list.length > 6
}

const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

// app web dello script del foglio "Felpe GMI Torino" (account di Imad); MERCH_SCRIPT_URL su Vercel, se c'è, ha la precedenza
const SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzrXM1WZrH_QgwCQ0BBbLNFiyGZvD2IdTUkDlUQF49Jquql33LtMhu6QaiPXQ8uNIWmWw/exec'

export default async function handler(req, res) {
  // MERCH_SCRIPT_URL=demo forza l'anteprima (felpe di esempio, niente salvato)
  const env = process.env.MERCH_SCRIPT_URL
  const url = env === 'demo' ? '' : env || SCRIPT_URL
  try {
    if (req.method === 'GET') {
      if (!url) return send(res, 200, DEMO, 'public, s-maxage=10, stale-while-revalidate=30')
      const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(12000) })
      const data = await r.json()
      if (!data.ok) return send(res, 502, { ok: false, errore: data.errore || 'foglio' })
      const { ok: _ok, ...pub } = data
      // numeri sempre aggiornati entro pochi secondi, senza far leggere il foglio a ogni telefono
      return send(res, 200, pub, 'public, s-maxage=5, stale-while-revalidate=20')
    }

    if (req.method === 'POST') {
      const b = await readBody(req)
      const felpe = [...new Set((Array.isArray(b.felpe) ? b.felpe : []).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 1000))]
      const order = {
        felpe,
        nome: clean(b.nome, 60),
        cognome: clean(b.cognome, 60),
        email: clean(b.email, 120).toLowerCase(),
        telefono: clean(b.telefono, 30),
        note: clean(b.note, 300),
      }
      if (!order.nome || !order.cognome || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(order.email) || !felpe.length) {
        return send(res, 400, { ok: false, errore: 'dati' })
      }
      if (felpe.length > 1) return send(res, 400, { ok: false, errore: 'troppe', max: 1 }) // una felpa per prenotazione
      if (tooMany(req)) return send(res, 429, { ok: false, errore: 'troppe-richieste' })
      if (!url) {
        // anteprima: nessun foglio collegato, niente viene salvato
        const f = felpe.map((n) => DEMO.felpe.find((x) => x.n === n)).filter(Boolean)
        if (f.some((x) => x.stato !== 'libera')) return send(res, 409, { ok: false, errore: 'prese', prese: f.filter((x) => x.stato !== 'libera').map((x) => x.n) })
        return send(res, 200, { ok: true, demo: true, codice: 'GMI-PROVA', data: new Date().toISOString(), felpe: f.map(({ n, colore, taglia }) => ({ n, colore, taglia })), prezzo: null, totale: null, pagamento: DEMO.pagamento, contatto: DEMO.contatto, mail: false })
      }
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(order),
        redirect: 'follow',
        signal: AbortSignal.timeout(25000),
      })
      const data = await r.json()
      return send(res, data.ok ? 200 : data.errore === 'prese' ? 409 : 400, data)
    }

    res.setHeader('Allow', 'GET, POST')
    return send(res, 405, { ok: false, errore: 'metodo' })
  } catch {
    return send(res, 502, { ok: false, errore: 'foglio' })
  }
}
