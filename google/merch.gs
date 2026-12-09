/**
 * GMI Torino · Felpe numerate (gmitorino.org/merch)
 * Script del foglio Google "Felpe GMI Torino": tiene le 30 felpe e le prenotazioni che arrivano dal sito.
 *
 * Il foglio, per chi lo usa:
 *   • Felpe        una riga per numero. Si cambia solo la colonna Stato (Libera, Prenotata, Pagata, Consegnata).
 *   • Riepilogo    i conti fatti da soli: quante libere, da pagare, soldi incassati, libere per colore e taglia.
 *   • Impostazioni prezzo, vendita aperta o chiusa, come pagare, contatto.
 *   • Come si usa  le istruzioni in breve.
 *   • Registro     l'elenco automatico delle prenotazioni arrivate dal sito (non serve toccarlo).
 *
 * Installazione e aggiornamenti: google/MERCH-ISTRUZIONI.md
 * Il sito legge solo numero, colore, taglia e se una felpa è libera: nomi, email e telefoni restano nel foglio.
 * Una felpa per prenotazione.
 */

const FOGLI = { felpe: 'Felpe', riepilogo: 'Riepilogo', impostazioni: 'Impostazioni', istruzioni: 'Come si usa', registro: 'Registro' }
const VECCHI_NOMI = { registro: 'Ordini', istruzioni: 'Istruzioni' } // la prima versione del foglio

const COLORI = ['Granata', 'Nera']
const TAGLIE = ['S', 'M', 'L', 'XL']
const STATI = ['Libera', 'Prenotata', 'Pagata', 'Consegnata', 'Non in vendita']

// colonne della scheda Felpe (si cercano per nome: l'ordine si può anche cambiare)
const INTESTAZIONE = ['N°', 'Colore', 'Taglia', 'Stato', 'Nome e cognome', 'Telefono', 'Email', 'Codice', 'Data', 'Note']
const SINONIMI = { Codice: ['Codice', 'Codice ordine'] }
const INTESTAZIONE_REGISTRO = ['Codice', 'Data', 'Nome', 'Cognome', 'Email', 'Telefono', 'Felpa', 'Prezzo', 'Note', 'Mail inviata']

const BORDEAUX = '#6e0b0e'
const CREMA = '#fffceb'
const ORO = '#c99434'
const TINTE_STATO = {
  Prenotata: { bg: '#fdebc8', fg: '#6b4a00' }, // da pagare
  Pagata: { bg: '#d9efd5', fg: '#1f5a1f' }, // da consegnare
  Consegnata: { bg: '#e9e6df', fg: '#55524c' }, // fatto
  'Non in vendita': { bg: '#efefef', fg: '#9a9a9a' },
}

// ---------- menu nel foglio ----------
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('GMI Merch')
    .addItem('Sistema il foglio (versione semplice)', 'aggiornaFoglio')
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
  INTESTAZIONE.forEach((nome) => {
    const nomi = SINONIMI[nome] || [nome]
    const i = titoli.findIndex((t) => nomi.includes(t))
    if (i >= 0) col[nome] = i + 1
  })
  // la prima versione aveva anche due caselle, Pagato e Consegnata
  if (titoli.indexOf('Pagato') >= 0) col.Pagato = titoli.indexOf('Pagato') + 1
  if (titoli.indexOf('Consegnata') >= 0) col.casellaConsegnata = titoli.indexOf('Consegnata') + 1
  return col
}

// Libera, Prenotata, Pagata, Consegnata, Non in vendita (capisce anche i nomi della prima versione)
function statoNormale(stato, nome, pagato, consegnata) {
  const s = String(stato || '').trim()
  if (s === 'Non in vendita') return s
  if (consegnata === true || s === 'Consegnata') return 'Consegnata'
  if (pagato === true || s === 'Pagata') return 'Pagata'
  if (s === 'Prenotata' || s === 'Presa' || nome) return 'Prenotata'
  return 'Libera'
}

function leggiFelpe(sh) {
  const col = colonne(sh)
  const righe = Math.max(sh.getLastRow() - 1, 0)
  if (!righe || !col['N°']) return { col, felpe: [] }
  const valori = sh.getRange(2, 1, righe, sh.getLastColumn()).getValues()
  const v = (r, k) => (col[k] ? r[col[k] - 1] : '')
  const felpe = valori
    .map((r, i) => ({
      riga: i + 2,
      n: Number(v(r, 'N°')),
      colore: String(v(r, 'Colore')).trim(),
      taglia: String(v(r, 'Taglia')).trim(),
      nome: String(v(r, 'Nome e cognome')).trim(),
      stato: statoNormale(v(r, 'Stato'), String(v(r, 'Nome e cognome')).trim(), v(r, 'Pagato'), col.casellaConsegnata ? r[col.casellaConsegnata - 1] : false),
    }))
    .filter((f) => f.n > 0)
  return { col, felpe }
}

// per il sito: libera, presa o no (non in vendita / colore o taglia sbagliati)
function statoPubblico(f) {
  if (f.stato === 'Non in vendita' || !COLORI.includes(f.colore) || !TAGLIE.includes(f.taglia)) return 'no'
  return f.stato === 'Libera' ? 'libera' : 'presa'
}

function impostazioni() {
  const sh = foglio(SpreadsheetApp.getActiveSpreadsheet(), 'impostazioni')
  const out = {}
  if (!sh) return out
  sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 2).getValues().forEach(([k, v]) => (out[String(k).trim()] = v))
  const prezzo = Number(String(out['Prezzo (€)'] ?? out['Prezzo'] ?? '').replace(',', '.'))
  return {
    prezzo: prezzo > 0 ? prezzo : null,
    aperta: String(out['Vendita aperta'] ?? 'Sì').trim().toLowerCase() !== 'no',
    pagamento: String(out['Come pagare'] ?? '').trim(),
    contatto: String(out['Contatto'] ?? '').trim(),
    avvisi: String(out['Email avvisi'] ?? '').trim(),
  }
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}

// GET: le felpe (senza dati personali) e le impostazioni pubbliche
function doGet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  const sh = foglio(ss, 'felpe')
  if (!sh) return json({ ok: false, errore: 'foglio-non-pronto' })
  const s = impostazioni()
  return json({
    ok: true,
    aperta: s.aperta,
    prezzo: s.prezzo,
    max: 1,
    pagamento: s.pagamento,
    contatto: s.contatto,
    felpe: leggiFelpe(sh).felpe.map((f) => ({ n: f.n, colore: f.colore, taglia: f.taglia, stato: statoPubblico(f) })),
  })
}

// ---------- prenotazione (una felpa) ----------
const pulito = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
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
  const nome = pulito(body.nome, 60)
  const cognome = pulito(body.cognome, 60)
  const email = pulito(body.email, 120).toLowerCase()
  const telefono = pulito(body.telefono, 30)
  const note = pulito(body.note, 300)
  const scelte = [...new Set((body.felpe || []).map(Number).filter((n) => n > 0))]
  if (!nome || !cognome || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !scelte.length) return json({ ok: false, errore: 'dati' })
  if (scelte.length > 1) return json({ ok: false, errore: 'troppe', max: 1 })

  const lock = LockService.getScriptLock()
  if (!lock.tryLock(20000)) return json({ ok: false, errore: 'occupato' })
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet()
    const sh = foglio(ss, 'felpe')
    const s = impostazioni()
    if (!s.aperta) return json({ ok: false, errore: 'chiusa' })

    const { col, felpe } = leggiFelpe(sh)
    const f = felpe.find((x) => x.n === scelte[0])
    if (!f || statoPubblico(f) !== 'libera') return json({ ok: false, errore: 'prese', prese: scelte })

    const registro = foglio(ss, 'registro')
    const codici = new Set(registro && registro.getLastRow() > 1 ? registro.getRange(2, 1, registro.getLastRow() - 1, 1).getValues().map((r) => String(r[0])) : [])
    const codice = nuovoCodice(codici)
    const ora = new Date()

    const scrivi = (k, v) => col[k] && sh.getRange(f.riga, col[k]).setValue(v)
    scrivi('Stato', col.Pagato ? 'Presa' : 'Prenotata') // nella prima versione del foglio lo stato si chiamava "Presa"
    scrivi('Nome e cognome', `${nome} ${cognome}`)
    scrivi('Telefono', telefono)
    scrivi('Email', email)
    scrivi('Codice', codice)
    scrivi('Data', ora)
    if (note) scrivi('Note', note)

    const felpa = `N° ${f.n} · ${f.colore} · ${f.taglia}`
    let rigaRegistro = 0
    if (registro) {
      registro.appendRow([codice, ora, nome, cognome, email, telefono, felpa, s.prezzo ?? '', note, 'No'])
      rigaRegistro = registro.getLastRow()
    }
    SpreadsheetApp.flush()

    const ordine = { codice, nome, cognome, email, telefono, note, felpe: [{ n: f.n, colore: f.colore, taglia: f.taglia }], prezzo: s.prezzo, totale: s.prezzo, pagamento: s.pagamento, contatto: s.contatto }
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
        MailApp.sendEmail({ to: s.avvisi, subject: `Nuova prenotazione felpa ${codice}`, body: `${nome} ${cognome} (${email}, ${telefono || 'senza telefono'})\n\n${felpa}\n\nPrezzo: ${s.prezzo ? s.prezzo + ' €' : 'da definire'}${note ? '\nNote: ' + note : ''}` })
      } catch (err) {
        /* l'avviso non è indispensabile */
      }
    }
    return json({ ok: true, codice, data: ora.toISOString(), felpe: ordine.felpe, prezzo: s.prezzo, totale: s.prezzo, pagamento: s.pagamento, contatto: s.contatto, mail })
  } finally {
    lock.releaseLock()
  }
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

// ======================================================================================
// Preparazione del foglio. "Sistema il foglio" si può lanciare quando si vuole: non perde
// nessun dato (nomi, stati, codici), rifà solo l'aspetto. Se il foglio è vuoto crea tutto.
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
  avviso('Foglio sistemato. Nella scheda "Felpe" si cambia solo la colonna Stato: Libera, Prenotata, Pagata, Consegnata.')
}

// per compatibilità con il menu della prima versione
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
    // si ricopiano i dati che ci sono, nel nuovo ordine di colonne
    const col = colonne(sh)
    const valori = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues()
    const v = (r, k) => (col[k] ? r[col[k] - 1] : '')
    righe = valori
      .filter((r) => Number(v(r, 'N°')) > 0)
      .map((r) => {
        const nome = String(v(r, 'Nome e cognome')).trim()
        const stato = statoNormale(v(r, 'Stato'), nome, v(r, 'Pagato'), col.casellaConsegnata ? r[col.casellaConsegnata - 1] : false)
        return [Number(v(r, 'N°')), v(r, 'Colore'), v(r, 'Taglia'), stato, nome, String(v(r, 'Telefono') ?? ''), v(r, 'Email'), v(r, 'Codice'), v(r, 'Data'), v(r, 'Note')]
      })
  } else {
    // foglio nuovo: 30 felpe con colore e taglia di ESEMPIO, da correggere
    righe = []
    for (let n = 1; n <= 30; n++) righe.push([n, COLORI[n % 2 === 1 ? 0 : 1], TAGLIE[(n - 1) % 4], 'Libera', '', '', '', '', '', ''])
  }
  if (!sh) sh = ss.insertSheet(FOGLI.felpe)

  // pulizia completa dell'aspetto (i dati sono in "righe")
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations().clearNote()
  sh.clear()
  sh.clearConditionalFormatRules()
  if (sh.getMaxColumns() > INTESTAZIONE.length) sh.deleteColumns(INTESTAZIONE.length + 1, sh.getMaxColumns() - INTESTAZIONE.length)
  if (sh.getMaxRows() > righe.length + 11) sh.deleteRows(righe.length + 12, sh.getMaxRows() - righe.length - 11)

  intestazione(sh, INTESTAZIONE)
  const n = righe.length
  sh.getRange(2, 6, n + 10, 1).setNumberFormat('@') // telefono come testo: non perde lo 0 o il +39
  sh.getRange(2, 1, n, INTESTAZIONE.length).setValues(righe).setVerticalAlignment('middle').setFontSize(11)
  sh.setRowHeights(2, n, 30)
  sh.getRange(2, 1, n, 1).setHorizontalAlignment('center').setFontWeight('bold').setFontSize(13)
  sh.getRange(2, 3, n, 1).setHorizontalAlignment('center')
  sh.getRange(2, 4, n, 1).setFontWeight('bold')
  sh.getRange(2, 9, n, 1).setNumberFormat('dd/mm/yyyy HH:mm')
  sh.getRange(2, 8, n, 1).setFontFamily('Roboto Mono')

  const lista = (valori) => SpreadsheetApp.newDataValidation().requireValueInList(valori, true).setAllowInvalid(false).build()
  sh.getRange(2, 2, n, 1).setDataValidation(lista(COLORI))
  sh.getRange(2, 3, n, 1).setDataValidation(lista(TAGLIE))
  sh.getRange(2, 4, n, 1).setDataValidation(lista(STATI))

  // ogni stato ha il suo colore, su tutta la riga
  const area = sh.getRange(2, 1, n, INTESTAZIONE.length)
  const regole = Object.entries(TINTE_STATO).map(([stato, t]) =>
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(`=$D2="${stato}"`).setBackground(t.bg).setFontColor(t.fg).setRanges([area]).build(),
  )
  regole.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Granata').setFontColor('#8f1a1e').setBold(true).setRanges([sh.getRange(2, 2, n, 1)]).build())
  sh.setConditionalFormatRules(regole)

  ;[52, 92, 64, 124, 190, 130, 210, 100, 130, 240].forEach((w, i) => sh.setColumnWidth(i + 1, w))
  sh.getRange(1, 1, n + 1, INTESTAZIONE.length).setBorder(true, true, true, true, true, true, '#e5d9bd', SpreadsheetApp.BorderStyle.SOLID)
  // nota sulla colonna Stato: si vede passandoci sopra
  sh.getRange(1, 4).setNote('Libera = si può prendere dal sito\nPrenotata = presa, da pagare\nPagata = pagata, da consegnare\nConsegnata = finito\nNon in vendita = non compare sul sito')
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
  sh.getRange(1, 1).setNote('Si riempie da solo: una riga per ogni prenotazione arrivata dal sito. Non serve toccarlo.')
  sh.setTabColor('#b9b2a6')
}

function sistemaRiepilogo(ss) {
  let sh = foglio(ss, 'riepilogo')
  if (!sh) sh = ss.insertSheet(FOGLI.riepilogo)
  sh.clear()
  sh.setHiddenGridlines(true)
  // il foglio è in italiano: nelle formule gli argomenti si separano con il punto e virgola
  const F = `'${FOGLI.felpe}'`
  const P = `'${FOGLI.impostazioni}'!B2`
  const conta = (stato) => `=COUNTIF(${F}!D2:D;"${stato}")`

  sh.getRange('A1').setValue('Felpe GMI Torino · riepilogo').setFontSize(18).setFontWeight('bold').setFontColor(BORDEAUX)
  sh.getRange('A2').setValue('Si aggiorna da solo: qui non si scrive niente.').setFontColor('#8a7a6a')

  const stati = [
    ['Libere', conta('Libera'), 'si possono ancora prendere dal sito', '#ffffff'],
    ['Prenotate', conta('Prenotata'), 'da pagare', TINTE_STATO.Prenotata.bg],
    ['Pagate', conta('Pagata'), 'da consegnare', TINTE_STATO.Pagata.bg],
    ['Consegnate', conta('Consegnata'), 'fatto', TINTE_STATO.Consegnata.bg],
    ['Non in vendita', conta('Non in vendita'), '', TINTE_STATO['Non in vendita'].bg],
  ]
  sh.getRange(4, 1, stati.length, 3).setValues(stati.map((r) => r.slice(0, 3)))
  stati.forEach((r, i) => sh.getRange(4 + i, 1, 1, 3).setBackground(r[3]))
  sh.getRange(4, 1, stati.length, 1).setFontWeight('bold')
  sh.getRange(4, 2, stati.length, 1).setFontSize(16).setFontWeight('bold').setHorizontalAlignment('center')
  sh.getRange(4, 3, stati.length, 1).setFontColor('#6b6258')
  sh.getRange(4, 1, stati.length, 3).setBorder(true, true, true, true, false, true, '#e5d9bd', SpreadsheetApp.BorderStyle.SOLID)

  sh.getRange('A10').setValue('Soldi').setFontWeight('bold').setFontColor(BORDEAUX).setFontSize(13)
  sh.getRange(11, 1, 2, 3).setValues([
    ['Incassati', `=IF(${P}="";"manca il prezzo";(B6+B7)*${P})`, 'felpe pagate o consegnate × prezzo'],
    ['Da incassare', `=IF(${P}="";"manca il prezzo";B5*${P})`, 'felpe prenotate × prezzo'],
  ])
  sh.getRange(11, 2, 2, 1).setNumberFormat('#,##0.00 "€"').setFontWeight('bold').setFontSize(14).setHorizontalAlignment('center')
  sh.getRange(11, 3, 2, 1).setFontColor('#6b6258')
  sh.getRange(11, 1, 2, 1).setFontWeight('bold')

  sh.getRange('A14').setValue('Ancora libere, per colore e taglia').setFontWeight('bold').setFontColor(BORDEAUX).setFontSize(13)
  sh.getRange(15, 1, 1, 6).setValues([['', ...TAGLIE, 'Totale']]).setBackground(BORDEAUX).setFontColor(CREMA).setFontWeight('bold').setHorizontalAlignment('center')
  COLORI.forEach((c, i) => {
    const r = 16 + i
    sh.getRange(r, 1).setValue(c).setFontWeight('bold')
    TAGLIE.forEach((t, j) => sh.getRange(r, 2 + j).setFormula(`=COUNTIFS(${F}!B2:B;"${c}";${F}!C2:C;"${t}";${F}!D2:D;"Libera")`))
    sh.getRange(r, 6).setFormula(`=SUM(B${r}:E${r})`).setFontWeight('bold')
  })
  sh.getRange(16, 2, COLORI.length, 5).setHorizontalAlignment('center').setFontSize(13)
  sh.getRange(15, 1, COLORI.length + 1, 6).setBorder(true, true, true, true, true, true, '#e5d9bd', SpreadsheetApp.BorderStyle.SOLID)
  // uno 0 vuol dire taglia finita in quel colore: si vede in rosso
  sh.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenNumberEqualTo(0).setFontColor('#c42a2f').setBackground('#fbe9e7').setRanges([sh.getRange(16, 2, COLORI.length, 4)]).build(),
  ])

  sh.setColumnWidth(1, 160)
  sh.setColumnWidth(2, 110)
  sh.setColumnWidth(3, 300)
  ;[4, 5, 6].forEach((c) => sh.setColumnWidth(c, 80))
  sh.setRowHeights(4, 5, 34)
  sh.setRowHeights(11, 2, 32)
  sh.setRowHeights(15, 3, 30)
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
    ['Tutto si fa nella scheda "Felpe", cambiando solo la colonna Stato:'],
    ['   Libera  →  la felpa si può prendere dal sito.'],
    ['   Prenotata  →  qualcuno l’ha presa dal sito (si scrive da solo). Deve ancora pagare.'],
    ['   Pagata  →  ha pagato. Manca solo la consegna.'],
    ['   Consegnata  →  finito.'],
    ['   Non in vendita  →  quella felpa non compare sul sito.'],
    [''],
    ['Felpa data a mano, senza sito: scrivi il nome e metti Stato = Prenotata (o Pagata).'],
    ['Prenotazione annullata: cancella nome, telefono, email e codice e rimetti Stato = Libera.'],
    ['Prezzo, chiusura delle prenotazioni, come pagare: scheda "Impostazioni".'],
    ['I conti (quante libere, quante da pagare, soldi incassati): scheda "Riepilogo".'],
    [''],
    ['Il sito si aggiorna da solo in pochi secondi. Una felpa per prenotazione.'],
    ['Non rinominare le schede "Felpe" e "Impostazioni": il sito le cerca con questo nome.'],
  ]
  sh.getRange(1, 1, testo.length, 1).setValues(testo).setWrap(true).setVerticalAlignment('middle').setFontSize(12)
  sh.setColumnWidth(1, 820)
  sh.getRange(1, 1).setFontSize(20).setFontWeight('bold').setFontColor(BORDEAUX)
  sh.getRange(3, 1).setFontWeight('bold')
  ;[['Prenotata', 5], ['Pagata', 6], ['Consegnata', 7], ['Non in vendita', 8]].forEach(([s, r]) => sh.getRange(r, 1).setBackground(TINTE_STATO[s].bg).setFontColor(TINTE_STATO[s].fg))
  sh.getRange(16, 1).setFontColor('#a8262b')
  sh.setRowHeights(2, testo.length - 1, 28)
  sh.setHiddenGridlines(true)
  sh.setTabColor(CREMA)
}
