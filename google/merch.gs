/**
 * GMI Torino · Felpe numerate (gmitorino.org/merch)
 * Script del foglio Google "Felpe GMI Torino": tiene le felpe numerate e le prenotazioni che arrivano dal sito.
 *
 * Il foglio, per chi lo usa:
 *   • Felpe        una riga per numero: Colore, Taglia e tre spunte.
 *                  Presa: spunta = sul sito è barrata. Togli la spunta = torna libera sul sito, in pochi secondi.
 *                  Pagata e Consegnata: solo per chi gestisce le felpe.
 *   • Riepilogo    i conti fatti da soli: quante libere, da pagare, soldi incassati, libere per colore e taglia.
 *   • Impostazioni prezzo, vendita aperta o chiusa, come pagare, contatto, password della pagina.
 *   • Come si usa  le istruzioni in breve.
 *   • Registro     l'elenco automatico delle prenotazioni arrivate dal sito (non serve toccarlo).
 *
 * Due persone sullo stesso numero: chi tocca "Prenota" per primo lo tiene per BLOCCO_MINUTI minuti mentre scrive i dati;
 * per gli altri è "in prenotazione". Se non conclude, torna libero da solo. I numeri tenuti stanno nelle proprietà
 * dello script (non nel foglio) e ogni operazione passa da un lucchetto (LockService): mai due persone sulla stessa felpa.
 *
 * Installazione e aggiornamenti: google/MERCH-ISTRUZIONI.md
 * Il sito legge solo numero, colore, taglia e se una felpa è libera: nomi, email e telefoni restano nel foglio.
 * Una felpa per prenotazione.
 */

const FOGLI = { felpe: 'Felpe', riepilogo: 'Riepilogo', impostazioni: 'Impostazioni', istruzioni: 'Come si usa', registro: 'Registro' }
const VECCHI_NOMI = { registro: 'Ordini', istruzioni: 'Istruzioni' } // la prima versione del foglio

const COLORI = ['Granata', 'Nera']
const TAGLIE = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
const BLOCCO_MINUTI = 5 // il tempo per completare la prenotazione dopo aver toccato "Prenota"

// colonne della scheda Felpe (si cercano per nome: l'ordine si può anche cambiare)
const INTESTAZIONE = ['N°', 'Colore', 'Taglia', 'Presa', 'Pagata', 'Consegnata', 'Nome e cognome', 'Telefono', 'Email', 'Codice', 'Data', 'Note']
const SINONIMI = { Codice: ['Codice', 'Codice ordine'], Pagata: ['Pagata', 'Pagato'] }
const INTESTAZIONE_REGISTRO = ['Codice', 'Data', 'Nome', 'Cognome', 'Email', 'Telefono', 'Felpa', 'Prezzo', 'Note', 'Mail inviata']

const BORDEAUX = '#6e0b0e'
const CREMA = '#fffceb'
const ORO = '#c99434'
const TINTE = {
  presa: { bg: '#fdebc8', fg: '#6b4a00' }, // da pagare
  pagata: { bg: '#d9efd5', fg: '#1f5a1f' }, // da consegnare
  consegnata: { bg: '#e9e6df', fg: '#55524c' }, // fatto
}

// ---------- menu nel foglio ----------
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('GMI Merch')
    .addItem('Sistema il foglio', 'aggiornaFoglio')
    .addItem('Libera i numeri in prenotazione', 'liberaTutti')
    .addItem('Prova la mail di riepilogo (a te)', 'provaMail')
    .addToUi()
}

// messaggio a comparsa nel foglio; se lo script parte dall'editor di Apps Script finisce nel registro
function avviso(testo) {
  try {
    SpreadsheetApp.getUi().alert(testo)
  } catch (err) {
    Logger.log(testo)
  }
}

function foglio(ss, chiave) {
  return ss.getSheetByName(FOGLI[chiave]) || (VECCHI_NOMI[chiave] ? ss.getSheetByName(VECCHI_NOMI[chiave]) : null)
}

// ---------- lettura della scheda Felpe (per nome di colonna) ----------
function colonne(sh) {
  const titoli = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map((t) => String(t).trim())
  const col = {}
  INTESTAZIONE.concat(['Stato']).forEach((nome) => {
    const nomi = SINONIMI[nome] || [nome]
    const i = titoli.findIndex((t) => nomi.includes(t))
    if (i >= 0) col[nome] = i + 1
  })
  return col
}

const vero = (x) => x === true || String(x).trim().toUpperCase() === 'TRUE'

// una riga della scheda Felpe; capisce anche le versioni precedenti del foglio
// (colonna Stato con Libera / Prenotata / Pagata / Consegnata / Non in vendita, o Disponibile / Presa con le caselle Pagato e Consegnata)
function leggiRiga(r, col, riga) {
  const v = (k) => (col[k] ? r[col[k] - 1] : '')
  let nome = String(v('Nome e cognome')).trim()
  let presa, pagata, consegnata
  if (col.Presa) {
    presa = vero(v('Presa'))
    pagata = vero(v('Pagata'))
    consegnata = vero(v('Consegnata'))
  } else {
    const s = String(v('Stato')).trim()
    consegnata = vero(v('Consegnata')) || s === 'Consegnata'
    pagata = vero(v('Pagata')) || s === 'Pagata' || consegnata
    presa = pagata || ['Prenotata', 'Presa', 'Non in vendita'].includes(s) || (!!nome && s !== 'Libera' && s !== 'Disponibile')
    if (s === 'Non in vendita' && !nome) nome = '(non in vendita)'
  }
  return {
    riga,
    n: Number(v('N°')),
    colore: String(v('Colore')).trim(),
    taglia: String(v('Taglia')).trim().toUpperCase(),
    presa,
    pagata,
    consegnata,
    nome,
    telefono: String(v('Telefono') ?? ''),
    email: v('Email'),
    codice: v('Codice'),
    data: v('Data'),
    note: v('Note'),
  }
}

function leggiFelpe(sh) {
  const col = colonne(sh)
  const righe = Math.max(sh.getLastRow() - 1, 0)
  if (!righe || !col['N°']) return { col, felpe: [] }
  const valori = sh.getRange(2, 1, righe, sh.getLastColumn()).getValues()
  const felpe = valori.map((r, i) => leggiRiga(r, col, i + 2)).filter((f) => f.n > 0)
  return { col, felpe }
}

// libera o presa secondo il foglio; "no" se manca il colore o la taglia (felpa non ancora caricata)
function statoBase(f) {
  if (!COLORI.includes(f.colore) || !TAGLIE.includes(f.taglia)) return 'no'
  return f.presa ? 'presa' : 'libera'
}

// per il sito: libera, presa, attesa (qualcuno la sta prenotando) o no
function statoPubblico(f, b) {
  const s = statoBase(f)
  return s === 'libera' && b[f.n] ? 'attesa' : s
}

// ---------- numeri tenuti mentre qualcuno scrive i dati ----------
function blocchi() {
  let b = {}
  try {
    b = JSON.parse(PropertiesService.getScriptProperties().getProperty('blocchi') || '{}') || {}
  } catch (err) {
    b = {}
  }
  const ora = Date.now()
  Object.keys(b).forEach((k) => {
    if (!(b[k] && b[k].fino > ora)) delete b[k]
  })
  return b
}

function salvaBlocchi(b) {
  PropertiesService.getScriptProperties().setProperty('blocchi', JSON.stringify(b))
}

// dal menu: se qualcosa si incastra, tutti i numeri "in prenotazione" tornano liberi
function liberaTutti() {
  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    salvaBlocchi({})
  } finally {
    lock.releaseLock()
  }
  avviso('Fatto: nessun numero è più "in prenotazione".')
}

function impostazioni() {
  const sh = foglio(SpreadsheetApp.getActiveSpreadsheet(), 'impostazioni')
  const out = {}
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(([k, v]) => (out[String(k).trim()] = v))
  const prezzo = Number(String(out['Prezzo (€)'] ?? out['Prezzo'] ?? '').replace(',', '.'))
  return {
    prezzo: prezzo > 0 ? prezzo : null,
    aperta: String(out['Vendita aperta'] ?? 'Sì').trim().toLowerCase() !== 'no',
    pagamento: String(out['Come pagare'] ?? '').trim(),
    contatto: String(out['Contatto'] ?? '').trim(),
    avvisi: String(out['Email avvisi'] ?? '').trim(),
    password: String(out['Password'] ?? '').trim(),
  }
}

// la password della pagina (Impostazioni): senza maiuscole e spazi in più, così dal telefono non si sbaglia
const normale = (v) => String(v ?? '').trim().toLowerCase()
const passwordOk = (s, data) => !s.password || normale(data) === normale(s.password)

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}

// le felpe (senza dati personali) e le impostazioni pubbliche
function felpePubbliche(s) {
  const sh = foglio(SpreadsheetApp.getActiveSpreadsheet(), 'felpe')
  if (!sh) return { ok: false, errore: 'foglio-non-pronto' }
  const b = blocchi()
  return {
    ok: true,
    aperta: s.aperta,
    prezzo: s.prezzo,
    max: 1,
    blocco: BLOCCO_MINUTI * 60,
    pagamento: s.pagamento,
    contatto: s.contatto,
    felpe: leggiFelpe(sh).felpe.map((f) => ({ n: f.n, colore: f.colore, taglia: f.taglia, stato: statoPubblico(f, b) })),
  }
}

// GET: per provare dal browser (?p= la password, se c'è). Il sito legge con POST { azione: 'leggi', password }:
// così la password non finisce mai in un indirizzo.
function doGet(e) {
  const s = impostazioni()
  if (!passwordOk(s, e && e.parameter && e.parameter.p)) return json({ ok: false, errore: 'password' })
  return json(felpePubbliche(s))
}

// ---------- dal sito: blocca, libera, prenota ----------
const pulito = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const gettone = (v) => (typeof v === 'string' && /^[\w-]{8,64}$/.test(v) ? v : '')
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function nuovoCodice(esistenti) {
  for (;;) {
    let c = 'GMI-'
    for (let i = 0; i < 4; i++) c += ALFABETO[Math.floor(Math.random() * ALFABETO.length)]
    if (!esistenti.has(c)) return c
  }
}

function doPost(e) {
  let body
  try {
    body = JSON.parse(e.postData.contents)
  } catch (err) {
    return json({ ok: false, errore: 'richiesta' })
  }
  const s = impostazioni()
  if (!passwordOk(s, body.password)) return json({ ok: false, errore: 'password' })
  if (body.azione === 'leggi') return json(felpePubbliche(s))
  if (body.azione === 'blocca') return blocca(body, s)
  if (body.azione === 'libera') return libera(body)
  return prenota(body, s) // la prima versione del sito mandava solo { felpe: [n], nome, ... }
}

// tiene il numero per chi ha toccato "Prenota", per BLOCCO_MINUTI minuti
function blocca(body, s) {
  const n = Number(body.n)
  const token = gettone(body.token)
  if (!(n > 0) || !token) return json({ ok: false, errore: 'dati' })
  if (!s.aperta) return json({ ok: false, errore: 'chiusa' })
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(15000)) return json({ ok: false, errore: 'occupato' })
  try {
    const f = leggiFelpe(foglio(SpreadsheetApp.getActiveSpreadsheet(), 'felpe')).felpe.find((x) => x.n === n)
    if (!f || statoBase(f) !== 'libera') return json({ ok: false, errore: 'presa' })
    const b = blocchi()
    const ora = Date.now()
    if (b[n] && b[n].t !== token) return json({ ok: false, errore: 'attesa', secondi: Math.ceil((b[n].fino - ora) / 1000) })
    // un numero per persona: se ne teneva un altro, lo lascia
    Object.keys(b).forEach((k) => {
      if (b[k].t === token && Number(k) !== n) delete b[k]
    })
    // se lo tiene già, il tempo non si allunga: è uguale per tutti
    const fino = b[n] ? b[n].fino : ora + BLOCCO_MINUTI * 60000
    b[n] = { t: token, fino }
    salvaBlocchi(b)
    return json({ ok: true, n, token, secondi: Math.ceil((fino - ora) / 1000), felpa: { n: f.n, colore: f.colore, taglia: f.taglia } })
  } finally {
    lock.releaseLock()
  }
}

// lascia il numero (indietro, cambio numero, pagina chiusa)
function libera(body) {
  const n = Number(body.n)
  const token = gettone(body.token)
  if (!(n > 0) || !token) return json({ ok: true })
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(10000)) return json({ ok: false, errore: 'occupato' })
  try {
    const b = blocchi()
    if (b[n] && b[n].t === token) {
      delete b[n]
      salvaBlocchi(b)
    }
    return json({ ok: true })
  } finally {
    lock.releaseLock()
  }
}

// la prenotazione: una felpa, scritta nella sua riga e nel Registro, poi la mail con la ricevuta
function prenota(body, s) {
  const nome = pulito(body.nome, 60)
  const cognome = pulito(body.cognome, 60)
  const email = pulito(body.email, 120).toLowerCase()
  const telefono = pulito(body.telefono, 30)
  const note = pulito(body.note, 300)
  const lista = Array.isArray(body.felpe) ? body.felpe : []
  if (lista.length > 1) return json({ ok: false, errore: 'troppe', max: 1 })
  const n = Number(body.n || lista[0])
  const token = gettone(body.token)
  if (!nome || !cognome || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !(n > 0)) return json({ ok: false, errore: 'dati' })

  const lock = LockService.getScriptLock()
  if (!lock.tryLock(20000)) return json({ ok: false, errore: 'occupato' })
  let ordine
  let registro
  let rigaRegistro = 0
  try {
    if (!s.aperta) return json({ ok: false, errore: 'chiusa' })
    const ss = SpreadsheetApp.getActiveSpreadsheet()
    const sh = foglio(ss, 'felpe')
    const { col, felpe } = leggiFelpe(sh)
    const f = felpe.find((x) => x.n === n)
    if (!f || statoBase(f) !== 'libera') return json({ ok: false, errore: 'presa' })
    const b = blocchi()
    if (b[n] && b[n].t !== token) return json({ ok: false, errore: 'attesa', secondi: Math.ceil((b[n].fino - Date.now()) / 1000) })

    registro = foglio(ss, 'registro')
    const codici = new Set(registro && registro.getLastRow() > 1 ? registro.getRange(2, 1, registro.getLastRow() - 1, 1).getValues().map((r) => String(r[0])) : [])
    const codice = nuovoCodice(codici)
    const ora = new Date()

    // la riga della felpa (se era una prenotazione annullata, i dati vecchi si sostituiscono)
    const scrivi = (k, v) => col[k] && sh.getRange(f.riga, col[k]).setValue(v)
    if (col.Presa) {
      scrivi('Presa', true)
      scrivi('Pagata', false)
      scrivi('Consegnata', false)
    } else scrivi('Stato', 'Prenotata')
    scrivi('Nome e cognome', `${nome} ${cognome}`)
    scrivi('Telefono', telefono)
    scrivi('Email', email)
    scrivi('Codice', codice)
    scrivi('Data', ora)
    // le note di una prenotazione annullata se ne vanno con lei; quelle su una felpa mai prenotata restano
    if (note || f.nome) scrivi('Note', note)

    // il numero non è più "in prenotazione"
    Object.keys(b).forEach((k) => {
      if (Number(k) === n || (token && b[k].t === token)) delete b[k]
    })
    salvaBlocchi(b)

    const felpa = `N° ${f.n} · ${f.colore} · ${f.taglia}`
    if (registro) {
      registro.appendRow([codice, ora, nome, cognome, email, telefono, felpa, s.prezzo ?? '', note, 'In invio'])
      rigaRegistro = registro.getLastRow()
    }
    SpreadsheetApp.flush()
    ordine = { codice, data: ora, nome, cognome, email, telefono, note, felpa, felpe: [{ n: f.n, colore: f.colore, taglia: f.taglia }], prezzo: s.prezzo, totale: s.prezzo, pagamento: s.pagamento, contatto: s.contatto }
  } finally {
    lock.releaseLock()
  }

  // la mail parte fuori dal lucchetto: chi prenota un altro numero intanto non aspetta
  let mail = false
  try {
    mandaMail(ordine)
    mail = true
    if (rigaRegistro) registro.getRange(rigaRegistro, 10).setValue('Sì')
  } catch (err) {
    if (rigaRegistro) registro.getRange(rigaRegistro, 10).setValue('No: ' + String(err).slice(0, 80))
  }
  if (s.avvisi) {
    try {
      MailApp.sendEmail({ to: s.avvisi, subject: `Nuova prenotazione felpa ${ordine.codice}`, body: `${nome} ${cognome} (${email}, ${telefono || 'senza telefono'})\n\n${ordine.felpa}\n\nPrezzo: ${s.prezzo ? s.prezzo + ' €' : 'da definire'}${note ? '\nNote: ' + note : ''}` })
    } catch (err) {
      /* l'avviso non è indispensabile */
    }
  }
  return json({ ok: true, codice: ordine.codice, data: ordine.data.toISOString(), felpe: ordine.felpe, prezzo: s.prezzo, totale: s.prezzo, pagamento: s.pagamento, contatto: s.contatto, mail })
}

// ---------- mail di riepilogo (gratis: parte dall'account Google che possiede il foglio) ----------
function mandaMail(o) {
  const euro = (v) => (v ? `${String(v).replace('.', ',')} €` : 'da definire')
  const righe = o.felpe
    .map((f) => `<tr><td style="padding:10px 0;border-bottom:1px solid #eadfc4;font:600 18px Georgia,serif;color:${BORDEAUX}">N° ${f.n}</td><td style="padding:10px 0;border-bottom:1px solid #eadfc4;color:#2b0a0c">Felpa ${f.colore.toLowerCase()} · taglia ${f.taglia}</td><td style="padding:10px 0;border-bottom:1px solid #eadfc4;text-align:right;color:#2b0a0c">${euro(o.prezzo)}</td></tr>`)
    .join('')
  const html = `
  <div style="background:${CREMA};padding:28px 16px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#2b0a0c">
    <div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #eadfc4;border-radius:14px;padding:28px">
      <p style="margin:0;font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:#8a5f12;font-weight:600">GMI Torino · Merch</p>
      <h1 style="margin:8px 0 4px;font:500 30px Georgia,serif;color:${BORDEAUX}">Prenotazione confermata</h1>
      <p style="margin:0 0 20px;color:#5a3a3c">Ciao ${o.nome}, grazie! Questa mail è la tua ricevuta: conservala.</p>
      <div style="background:${CREMA};border:1px dashed ${ORO};border-radius:10px;padding:14px 16px;margin-bottom:18px">
        <p style="margin:0;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#8a5f12">Codice prenotazione</p>
        <p style="margin:4px 0 0;font:700 26px ui-monospace,Menlo,monospace;color:${BORDEAUX};letter-spacing:.06em">${o.codice}</p>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:15px">${righe}
        <tr><td colspan="2" style="padding:12px 0 0;font-weight:700">Totale</td><td style="padding:12px 0 0;text-align:right;font-weight:700">${euro(o.totale)}</td></tr>
      </table>
      ${o.pagamento ? `<p style="margin:20px 0 0;padding:12px 14px;background:#f6efe0;border-radius:10px"><strong>Come pagare:</strong> ${o.pagamento}</p>` : ''}
      <p style="margin:18px 0 0;font-size:14px;color:#5a3a3c">A nome di ${o.nome} ${o.cognome}${o.telefono ? ' · ' + o.telefono : ''}</p>
      ${o.contatto ? `<p style="margin:6px 0 0;font-size:14px;color:#5a3a3c">Domande? Scrivi a ${o.contatto}</p>` : ''}
    </div>
    <p style="max-width:520px;margin:14px auto 0;font-size:12px;color:#8a7a6a;text-align:center">GMI Torino · Giovani Musulmani d’Italia · gmitorino.org</p>
  </div>`
  const testo = `Prenotazione confermata\nCodice: ${o.codice}\n\n${o.felpe.map((f) => `N° ${f.n} · ${f.colore} · ${f.taglia}`).join('\n')}\nTotale: ${euro(o.totale)}\n${o.pagamento ? '\nCome pagare: ' + o.pagamento : ''}${o.contatto ? '\nDomande: ' + o.contatto : ''}\n\nGMI Torino · gmitorino.org`
  const mail = { to: o.email, subject: `Felpa GMI Torino · prenotazione ${o.codice}`, htmlBody: html, body: testo, name: 'GMI Torino' }
  // le risposte vanno all'indirizzo di contatto (Impostazioni), non all'account che possiede il foglio
  const rispondi = (String(o.contatto || '').match(/[^\s@]+@[^\s@]+\.[^\s@]+/) || [])[0]
  if (rispondi) mail.replyTo = rispondi
  // con Resend (google/merch-resend.gs) la mail parte da merch@gmitorino.org
  if (typeof mandaConResend === 'function' && mandaConResend(o, mail)) return
  MailApp.sendEmail(mail)
}

function provaMail() {
  const me = Session.getActiveUser().getEmail()
  const s = impostazioni()
  mandaMail({ codice: 'GMI-PROVA', nome: 'Prova', cognome: 'GMI', email: me, telefono: '', felpe: [{ n: 7, colore: 'Granata', taglia: 'M' }], prezzo: s.prezzo, totale: s.prezzo, pagamento: s.pagamento, contatto: s.contatto })
  avviso('Mail di prova mandata a ' + me)
}

// ---------- mentre si scrive nel foglio ----------
// Pagata vuol dire anche Presa; Consegnata vuol dire anche Pagata (si paga alla consegna).
// Togli Presa: la felpa torna libera (via anche Pagata e Consegnata; i dati della persona restano, barrati).
// Presa messa a mano: la data si scrive da sola.
function onEdit(e) {
  try {
    const sh = e.range.getSheet()
    if (sh.getName() !== FOGLI.felpe) return
    const col = colonne(sh)
    if (!col.Presa || !col.Pagata || !col.Consegnata) return
    const c0 = e.range.getColumn()
    const nc = e.range.getNumColumns()
    const tocca = (k) => col[k] >= c0 && col[k] < c0 + nc
    if (!tocca('Presa') && !tocca('Pagata') && !tocca('Consegnata')) return
    const r0 = Math.max(e.range.getRow(), 2)
    const r1 = e.range.getRow() + e.range.getNumRows() - 1
    for (let r = r0; r <= r1; r++) {
      const cella = (k) => sh.getRange(r, col[k])
      const presa = cella('Presa').getValue() === true
      let pagata = cella('Pagata').getValue() === true
      const consegnata = cella('Consegnata').getValue() === true
      if (tocca('Presa') && !presa) {
        if (pagata) cella('Pagata').setValue(false)
        if (consegnata) cella('Consegnata').setValue(false)
        continue
      }
      if (tocca('Consegnata') && consegnata && !pagata) {
        cella('Pagata').setValue(true)
        pagata = true
      }
      if (pagata && !presa) cella('Presa').setValue(true)
      if ((presa || pagata) && col.Data && !cella('Data').getValue()) cella('Data').setValue(new Date())
    }
  } catch (err) {
    /* mai bloccare chi sta scrivendo nel foglio */
  }
}

// ======================================================================================
// Preparazione del foglio. "Sistema il foglio" si può lanciare quando si vuole: non perde
// nessun dato (nomi, spunte, codici), rifà solo l'aspetto. Se il foglio è vuoto crea tutto.
// ======================================================================================
function aggiornaFoglio() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  ss.setSpreadsheetLocale('it_IT')
  ss.setSpreadsheetTimeZone('Europe/Rome')

  sistemaFelpe(ss)
  sistemaImpostazioni(ss)
  sistemaRegistro(ss)
  sistemaRiepilogo(ss)
  sistemaIstruzioni(ss)

  // ordine delle schede: quella di tutti i giorni per prima
  ;['felpe', 'riepilogo', 'impostazioni', 'istruzioni', 'registro'].forEach((k, i) => {
    ss.setActiveSheet(foglio(ss, k))
    ss.moveActiveSheet(i + 1)
  })
  const vuoto = ss.getSheetByName('Foglio1') || ss.getSheetByName('Sheet1')
  if (vuoto && vuoto.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(vuoto)
  ss.setActiveSheet(foglio(ss, 'felpe'))
  avviso('Foglio sistemato. Nella scheda "Felpe": Colore e Taglia di ogni numero, e la spunta Presa (togli la spunta = torna libera sul sito).')
}

// per compatibilità con il menu delle versioni precedenti
function preparaFoglio() {
  aggiornaFoglio()
}

function intestazione(sh, titoli) {
  sh.getRange(1, 1, 1, titoli.length).setValues([titoli]).setBackground(BORDEAUX).setFontColor(CREMA).setFontWeight('bold').setVerticalAlignment('middle')
  sh.setRowHeight(1, 34)
  sh.setFrozenRows(1)
}

function sistemaFelpe(ss) {
  let sh = foglio(ss, 'felpe')
  let righe
  if (sh && sh.getLastRow() > 1) {
    // si ricopiano i dati che ci sono, nel nuovo ordine di colonne (qualsiasi versione del foglio)
    righe = leggiFelpe(sh).felpe.map((f) => [f.n, f.colore, f.taglia, f.presa, f.pagata, f.consegnata, f.nome, f.telefono, f.email, f.codice, f.data, f.note])
  } else {
    // foglio nuovo: 30 numeri, colore e taglia da mettere (finché mancano, sul sito non si possono prendere)
    righe = []
    for (let n = 1; n <= 30; n++) righe.push([n, '', '', false, false, false, '', '', '', '', '', ''])
  }
  if (!sh) sh = ss.insertSheet(FOGLI.felpe)

  // pulizia completa dell'aspetto (i dati sono in "righe")
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations().clearNote()
  sh.clear()
  sh.clearConditionalFormatRules()
  // esattamente le colonne dell'intestazione, e 10 righe vuote sotto le felpe (la versione 3 aveva 10 colonne: se ne aggiungono)
  const cols = INTESTAZIONE.length
  const rows = righe.length + 11
  if (sh.getMaxColumns() < cols) sh.insertColumnsAfter(sh.getMaxColumns(), cols - sh.getMaxColumns())
  if (sh.getMaxColumns() > cols) sh.deleteColumns(cols + 1, sh.getMaxColumns() - cols)
  if (sh.getMaxRows() < rows) sh.insertRowsAfter(sh.getMaxRows(), rows - sh.getMaxRows())
  if (sh.getMaxRows() > rows) sh.deleteRows(rows + 1, sh.getMaxRows() - rows)

  intestazione(sh, INTESTAZIONE)
  sh.setFrozenColumns(1)
  const n = righe.length
  sh.getRange(2, 8, n + 10, 1).setNumberFormat('@') // telefono come testo: non perde lo 0 o il +39
  sh.getRange(2, 1, n, INTESTAZIONE.length).setValues(righe).setVerticalAlignment('middle').setFontSize(11)
  sh.setRowHeights(2, n, 30)
  sh.getRange(2, 1, n, 1).setHorizontalAlignment('center').setFontWeight('bold').setFontSize(13)
  sh.getRange(2, 3, n, 1).setHorizontalAlignment('center')
  sh.getRange(2, 4, n, 3).insertCheckboxes().setHorizontalAlignment('center')
  sh.getRange(2, 11, n, 1).setNumberFormat('dd/mm/yyyy HH:mm')
  sh.getRange(2, 10, n, 1).setFontFamily('Roboto Mono')

  const lista = (valori) => SpreadsheetApp.newDataValidation().requireValueInList(valori, true).setAllowInvalid(false).build()
  sh.getRange(2, 2, n, 1).setDataValidation(lista(COLORI))
  sh.getRange(2, 3, n, 1).setDataValidation(lista(TAGLIE))

  // colori delle righe: arancione da pagare, verde da consegnare, grigio fatto
  const area = sh.getRange(2, 1, n, INTESTAZIONE.length)
  const dati = sh.getRange(2, 7, n, INTESTAZIONE.length - 6)
  const regola = () => SpreadsheetApp.newConditionalFormatRule()
  sh.setConditionalFormatRules([
    regola().whenFormulaSatisfied('=AND($D2=TRUE;$F2=TRUE)').setBackground(TINTE.consegnata.bg).setFontColor(TINTE.consegnata.fg).setRanges([area]).build(),
    regola().whenFormulaSatisfied('=AND($D2=TRUE;$E2=TRUE)').setBackground(TINTE.pagata.bg).setFontColor(TINTE.pagata.fg).setRanges([area]).build(),
    regola().whenFormulaSatisfied('=$D2=TRUE').setBackground(TINTE.presa.bg).setFontColor(TINTE.presa.fg).setRanges([area]).build(),
    // prenotazione annullata (spunta tolta): i dati restano, barrati, finché qualcuno non la riprende
    regola().whenFormulaSatisfied('=AND($D2=FALSE;$G2<>"")').setFontColor('#a59c91').setStrikethrough(true).setRanges([dati]).build(),
    // colore o taglia da mettere
    regola().whenCellEmpty().setBackground('#fff3c4').setRanges([sh.getRange(2, 2, n, 2)]).build(),
    regola().whenTextEqualTo('Granata').setFontColor('#8f1a1e').setBold(true).setRanges([sh.getRange(2, 2, n, 1)]).build(),
  ])

  ;[52, 92, 64, 64, 64, 96, 190, 130, 210, 100, 130, 240].forEach((w, i) => sh.setColumnWidth(i + 1, w))
  sh.getRange(1, 1, n + 1, INTESTAZIONE.length).setBorder(true, true, true, true, true, true, '#e5d9bd', SpreadsheetApp.BorderStyle.SOLID)
  sh.getRange(1, 4, 1, 3).setHorizontalAlignment('center')
  // note sulle intestazioni: si vedono passandoci sopra
  sh.getRange(1, 2).setNote('Il colore vero della felpa con questo numero.\nVuoto = sul sito non si può prendere.')
  sh.getRange(1, 3).setNote('La taglia vera della felpa con questo numero.\nVuoto = sul sito non si può prendere.')
  sh.getRange(1, 4).setNote('Spunta = presa: sul sito è barrata.\nTogli la spunta = torna libera sul sito, in pochi secondi.\nQuando qualcuno prenota dal sito si mette da sola.')
  sh.getRange(1, 5).setNote('Spuntala quando ha pagato.')
  sh.getRange(1, 6).setNote('Spuntala alla consegna (si spunta anche Pagata).')
  sh.setTabColor(BORDEAUX)
}

function sistemaImpostazioni(ss) {
  let sh = foglio(ss, 'impostazioni')
  const attuali = {}
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(([k, v]) => (attuali[String(k).trim()] = v))
  if (!sh) sh = ss.insertSheet(FOGLI.impostazioni)
  const val = (k, d) => (attuali[k] !== undefined && attuali[k] !== '' ? attuali[k] : d)
  const righe = [
    ['Prezzo (€)', val('Prezzo (€)', ''), 'Solo il numero, per esempio 35. Vuoto = sul sito c’è scritto "Prezzo in arrivo".'],
    ['Vendita aperta', val('Vendita aperta', 'Sì'), 'Sì = si prenota dal sito. No = il sito mostra le felpe ma non fa prenotare.'],
    ['Come pagare', val('Come pagare', 'Paghi alla consegna, in contanti o con Satispay.'), 'Compare sul sito e nella mail di ricevuta.'],
    ['Contatto', val('Contatto', 'gmitorino@gmail.com'), 'Email o numero WhatsApp per le domande. Le risposte alle ricevute arrivano qui.'],
    ['Email avvisi', val('Email avvisi', ''), 'Facoltativo: a ogni prenotazione arriva una mail anche a questo indirizzo.'],
    ['Password', val('Password', ''), 'La password per entrare nella pagina delle felpe (maiuscole e minuscole non contano). Vuota = pagina aperta a tutti. Se la cambiate, chi è già entrato la deve rimettere.'],
  ]
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations()
  sh.clear()
  intestazione(sh, ['Cosa', 'Valore', 'Spiegazione'])
  sh.getRange(2, 1, righe.length, 3).setValues(righe).setVerticalAlignment('middle').setWrap(true)
  sh.getRange(2, 1, righe.length, 1).setFontWeight('bold')
  sh.getRange(2, 2, righe.length, 1).setBackground('#fff8e1').setFontSize(12)
  sh.getRange(2, 3, righe.length, 1).setFontColor('#6b6258')
  sh.getRange(3, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Sì', 'No'], true).build())
  sh.setColumnWidth(1, 150)
  sh.setColumnWidth(2, 320)
  sh.setColumnWidth(3, 460)
  sh.setRowHeights(2, righe.length, 40)
  if (sh.getMaxRows() > 40) sh.deleteRows(41, sh.getMaxRows() - 40)
  sh.setTabColor(ORO)
}

function sistemaRegistro(ss) {
  let sh = foglio(ss, 'registro')
  if (!sh) {
    sh = ss.insertSheet(FOGLI.registro)
    intestazione(sh, INTESTAZIONE_REGISTRO)
  }
  if (sh.getName() !== FOGLI.registro) sh.setName(FOGLI.registro)
  sh.getRange(1, 7).setValue('Felpa')
  sh.getRange(1, 8).setValue('Prezzo')
  ;[100, 130, 110, 120, 210, 120, 200, 70, 220, 96].forEach((w, i) => sh.setColumnWidth(i + 1, w))
  sh.getRange('B:B').setNumberFormat('dd/mm/yyyy HH:mm')
  sh.getRange(1, 1).setNote('Si riempie da solo: una riga per ogni prenotazione arrivata dal sito, anche quelle poi annullate. Non serve toccarlo.')
  sh.setTabColor('#b9b2a6')
}

function sistemaRiepilogo(ss) {
  let sh = foglio(ss, 'riepilogo')
  if (!sh) sh = ss.insertSheet(FOGLI.riepilogo)
  sh.clear()
  sh.clearConditionalFormatRules()
  sh.setHiddenGridlines(true)
  // il foglio è in italiano: nelle formule gli argomenti si separano con il punto e virgola
  const F = `'${FOGLI.felpe}'`
  const P = `'${FOGLI.impostazioni}'!B2`

  sh.getRange('A1').setValue('Felpe GMI Torino · riepilogo').setFontSize(18).setFontWeight('bold').setFontColor(BORDEAUX)
  sh.getRange('A2').setValue('Si aggiorna da solo: qui non si scrive niente.').setFontColor('#8a7a6a')

  const stati = [
    ['Libere sul sito', `=COUNTIFS(${F}!D2:D;FALSE;${F}!B2:B;"<>";${F}!C2:C;"<>")`, 'si possono ancora prenotare', '#ffffff'],
    ['Prese, da pagare', `=COUNTIFS(${F}!D2:D;TRUE;${F}!E2:E;FALSE)`, 'arancioni nella scheda Felpe', TINTE.presa.bg],
    ['Pagate, da consegnare', `=COUNTIFS(${F}!E2:E;TRUE;${F}!F2:F;FALSE)`, 'verdi', TINTE.pagata.bg],
    ['Consegnate', `=COUNTIF(${F}!F2:F;TRUE)`, 'grigie: fatto', TINTE.consegnata.bg],
    ['Senza colore o taglia', `=SUMPRODUCT((${F}!A2:A<>"")*(((${F}!B2:B="")+(${F}!C2:C=""))>0))`, 'gialle: da completare, sul sito non si possono prendere', '#fff3c4'],
  ]
  sh.getRange(4, 1, stati.length, 3).setValues(stati.map((r) => r.slice(0, 3)))
  stati.forEach((r, i) => sh.getRange(4 + i, 1, 1, 3).setBackground(r[3]))
  sh.getRange(4, 1, stati.length, 1).setFontWeight('bold')
  sh.getRange(4, 2, stati.length, 1).setFontSize(16).setFontWeight('bold').setHorizontalAlignment('center')
  sh.getRange(4, 3, stati.length, 1).setFontColor('#6b6258')
  sh.getRange(4, 1, stati.length, 3).setBorder(true, true, true, true, false, true, '#e5d9bd', SpreadsheetApp.BorderStyle.SOLID)

  sh.getRange('A10').setValue('Soldi').setFontWeight('bold').setFontColor(BORDEAUX).setFontSize(13)
  sh.getRange(11, 1, 2, 3).setValues([
    ['Incassati', `=IF(${P}="";"manca il prezzo";COUNTIF(${F}!E2:E;TRUE)*${P})`, 'felpe pagate × prezzo'],
    ['Da incassare', `=IF(${P}="";"manca il prezzo";B5*${P})`, 'felpe prese e non ancora pagate × prezzo'],
  ])
  sh.getRange(11, 2, 2, 1).setNumberFormat('#,##0.00 "€"').setFontWeight('bold').setFontSize(14).setHorizontalAlignment('center')
  sh.getRange(11, 3, 2, 1).setFontColor('#6b6258')
  sh.getRange(11, 1, 2, 1).setFontWeight('bold')

  sh.getRange('A14').setValue('Ancora libere, per colore e taglia').setFontWeight('bold').setFontColor(BORDEAUX).setFontSize(13)
  sh.getRange(15, 1, 1, TAGLIE.length + 2).setValues([['', ...TAGLIE, 'Totale']]).setBackground(BORDEAUX).setFontColor(CREMA).setFontWeight('bold').setHorizontalAlignment('center')
  COLORI.forEach((c, i) => {
    const r = 16 + i
    sh.getRange(r, 1).setValue(c).setFontWeight('bold')
    // "–" = in quel colore quella taglia non c'è proprio; 0 = c'era ed è finita
    TAGLIE.forEach((t, j) =>
      sh.getRange(r, 2 + j).setFormula(`=IF(COUNTIFS(${F}!B2:B;"${c}";${F}!C2:C;"${t}")=0;"–";COUNTIFS(${F}!B2:B;"${c}";${F}!C2:C;"${t}";${F}!D2:D;FALSE))`),
    )
    sh.getRange(r, TAGLIE.length + 2).setFormula(`=SUM(B${r}:${String.fromCharCode(65 + TAGLIE.length)}${r})`).setFontWeight('bold')
  })
  sh.getRange(16, 2, COLORI.length, TAGLIE.length + 1).setHorizontalAlignment('center').setFontSize(13)
  sh.getRange(16, 2, COLORI.length, TAGLIE.length).setFontColor('#6b6258')
  sh.getRange(15, 1, COLORI.length + 1, TAGLIE.length + 2).setBorder(true, true, true, true, true, true, '#e5d9bd', SpreadsheetApp.BorderStyle.SOLID)
  // uno 0 vuol dire taglia finita in quel colore: si vede in rosso
  sh.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenNumberEqualTo(0).setFontColor('#c42a2f').setBackground('#fbe9e7').setRanges([sh.getRange(16, 2, COLORI.length, TAGLIE.length)]).build(),
  ])

  sh.setColumnWidth(1, 180)
  sh.setColumnWidth(2, 110)
  sh.setColumnWidth(3, 300)
  for (let c = 4; c <= TAGLIE.length + 2; c++) sh.setColumnWidth(c, 72)
  sh.setRowHeights(4, stati.length, 34)
  sh.setRowHeights(11, 2, 32)
  sh.setRowHeights(15, COLORI.length + 1, 30)
  sh.setTabColor('#a7af92')
}

function sistemaIstruzioni(ss) {
  let sh = foglio(ss, 'istruzioni')
  if (!sh) sh = ss.insertSheet(FOGLI.istruzioni)
  if (sh.getName() !== FOGLI.istruzioni) sh.setName(FOGLI.istruzioni)
  sh.clear()
  const testo = [
    ['Come si usa'],
    [''],
    ['Scheda "Felpe": una riga per ogni felpa numerata.'],
    ['   1. Colore e Taglia: sceglieteli dal menu di ogni riga, come sono le felpe vere. Le celle gialle sono da completare: senza colore o taglia la felpa sul sito non si può prendere.'],
    ['   2. Presa: quando qualcuno prenota dal sito si spunta da sola. Spunta = sul sito è barrata. Togli la spunta = torna libera sul sito, in pochi secondi.'],
    ['   3. Pagata e Consegnata: spuntatele voi quando succede (Consegnata spunta anche Pagata).'],
    [''],
    ['Colori delle righe: arancione = da pagare · verde = pagata, da consegnare · grigio = consegnata.'],
    ['Dati barrati = prenotazione annullata (spunta Presa tolta): la felpa è di nuovo libera, i dati vecchi restano finché qualcuno non la riprende.'],
    ['Felpa data a mano, senza sito: spunta Presa e scrivi il nome.'],
    [''],
    ['Sul sito, chi tocca "Prenota" tiene il numero per 5 minuti mentre scrive i dati: in quei minuti gli altri lo vedono "in prenotazione". Se si incastra qualcosa: menu GMI Merch → Libera i numeri in prenotazione.'],
    ['Prezzo, chiusura delle prenotazioni, come pagare, password della pagina: scheda "Impostazioni".'],
    ['I conti: scheda "Riepilogo". Lo storico di tutte le prenotazioni: scheda "Registro".'],
    [''],
    ['Non rinominare le schede "Felpe" e "Impostazioni" e non cambiare i titoli delle colonne: il sito li cerca per nome.'],
  ]
  sh.getRange(1, 1, testo.length, 1).setValues(testo).setWrap(true).setVerticalAlignment('middle').setFontSize(12)
  sh.setColumnWidth(1, 860)
  sh.getRange(1, 1).setFontSize(20).setFontWeight('bold').setFontColor(BORDEAUX)
  sh.getRange(3, 1).setFontWeight('bold')
  sh.getRange(4, 1).setBackground('#fff3c4')
  sh.getRange(8, 1).setBackground(TINTE.presa.bg)
  sh.getRange(9, 1).setFontColor('#8a7a6a')
  sh.getRange(16, 1).setFontColor('#a8262b')
  sh.setRowHeights(2, testo.length - 1, 30)
  sh.setHiddenGridlines(true)
  sh.setTabColor(CREMA)
}
