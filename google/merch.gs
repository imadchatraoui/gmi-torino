/**
 * GMI Torino · Merch (felpe numerate)
 * Script per Google Fogli: tiene le 30 felpe e le prenotazioni del sito gmitorino.org/merch.
 *
 * Come si installa (una volta sola): vedi google/MERCH-ISTRUZIONI.md
 *   1. Foglio Google nuovo → Estensioni → Apps Script → incolla questo file → Salva
 *   2. Torna al foglio, ricarica la pagina → menu "GMI Merch" → "Prepara il foglio"
 *   3. Apps Script → Esegui il deployment → Nuovo deployment → App web
 *      (Esegui come: Me · Chi può accedere: Chiunque) → copia l'URL e mettilo su Vercel (MERCH_SCRIPT_URL)
 *
 * Il sito legge solo numero, colore, taglia e se una felpa è libera: nomi, email e telefoni restano nel foglio.
 */

const FOGLIO_FELPE = 'Felpe'
const FOGLIO_ORDINI = 'Ordini'
const FOGLIO_IMPOSTAZIONI = 'Impostazioni'
const FOGLIO_ISTRUZIONI = 'Istruzioni'

const COLORI = ['Granata', 'Nera']
const TAGLIE = ['S', 'M', 'L', 'XL']
const STATI = ['Disponibile', 'Presa', 'Non in vendita']

// colonne del foglio Felpe (1 = A)
const C = { n: 1, colore: 2, taglia: 3, stato: 4, nome: 5, telefono: 6, email: 7, codice: 8, data: 9, pagato: 10, consegnata: 11, note: 12 }
const INTESTAZIONE_FELPE = ['N°', 'Colore', 'Taglia', 'Stato', 'Nome e cognome', 'Telefono', 'Email', 'Codice ordine', 'Data', 'Pagato', 'Consegnata', 'Note']
const INTESTAZIONE_ORDINI = ['Codice', 'Data', 'Nome', 'Cognome', 'Email', 'Telefono', 'Felpe', 'Totale', 'Note', 'Mail inviata']

const MITTENTE = 'GMI Torino <merch@gmitorino.org>' // usato con Resend (dominio gmitorino.org verificato)

const BORDEAUX = '#6e0b0e'
const CREMA = '#fffceb'
const ORO = '#c99434'

// ---------- menu nel foglio ----------
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('GMI Merch')
    .addItem('Prepara il foglio (la prima volta)', 'preparaFoglio')
    .addItem('Prova la mail di riepilogo (a te)', 'provaMail')
    .addToUi()
}

// ---------- preparazione: crea le schede formattate, senza cancellare niente di esistente ----------
function preparaFoglio() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  ss.setSpreadsheetLocale('it_IT')
  ss.setSpreadsheetTimeZone('Europe/Rome')

  creaIstruzioni(ss)
  creaFelpe(ss)
  creaOrdini(ss)
  creaImpostazioni(ss)

  // la prima scheda vuota creata da Google ("Foglio1"), se c'è e non è usata
  const vuoto = ss.getSheetByName('Foglio1') || ss.getSheetByName('Sheet1')
  if (vuoto && vuoto.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(vuoto)

  ss.setActiveSheet(ss.getSheetByName(FOGLIO_FELPE))
  avviso('Foglio pronto. Ora correggi colore e taglia delle 30 felpe nella scheda "Felpe" e il prezzo in "Impostazioni".')
}

// messaggio a comparsa nel foglio; se lo script parte dall'editor di Apps Script finisce nel registro
function avviso(testo) {
  try {
    SpreadsheetApp.getUi().alert(testo)
  } catch (err) {
    Logger.log(testo)
  }
}

function intestazione(sh, titoli) {
  const r = sh.getRange(1, 1, 1, titoli.length)
  r.setValues([titoli]).setBackground(BORDEAUX).setFontColor(CREMA).setFontWeight('bold').setVerticalAlignment('middle')
  sh.setRowHeight(1, 36)
  sh.setFrozenRows(1)
}

function creaFelpe(ss) {
  let sh = ss.getSheetByName(FOGLIO_FELPE)
  if (sh) return
  sh = ss.insertSheet(FOGLIO_FELPE, 1)
  intestazione(sh, INTESTAZIONE_FELPE)

  // 30 felpe: colore e taglia sono SEGNAPOSTO, da correggere con quelli veri
  const righe = []
  for (let n = 1; n <= 30; n++) {
    righe.push([n, COLORI[n % 2 === 1 ? 0 : 1], TAGLIE[(n - 1) % 4], 'Disponibile', '', '', '', '', '', false, false, ''])
  }
  sh.getRange(2, 1, 30, INTESTAZIONE_FELPE.length).setValues(righe)

  const tutto = sh.getRange(2, 1, 30, INTESTAZIONE_FELPE.length)
  tutto.setVerticalAlignment('middle').setFontSize(11)
  sh.setRowHeights(2, 30, 30)
  sh.getRange(2, C.n, 30, 1).setHorizontalAlignment('center').setFontWeight('bold').setFontSize(13)
  sh.getRange(2, C.data, 30, 1).setNumberFormat('dd/mm/yyyy HH:mm')

  // menu a tendina e caselle
  const lista = (valori) => SpreadsheetApp.newDataValidation().requireValueInList(valori, true).setAllowInvalid(false).build()
  sh.getRange(2, C.colore, 30, 1).setDataValidation(lista(COLORI))
  sh.getRange(2, C.taglia, 30, 1).setDataValidation(lista(TAGLIE)).setHorizontalAlignment('center')
  sh.getRange(2, C.stato, 30, 1).setDataValidation(lista(STATI))
  sh.getRange(2, C.pagato, 30, 2).insertCheckboxes()

  // colori automatici: riga presa in rosso chiaro, pagata in verde, non in vendita in grigio
  const area = sh.getRange(2, 1, 30, INTESTAZIONE_FELPE.length)
  const regole = [
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($D2="Presa",$J2=TRUE)').setBackground('#dcefd9').setRanges([area]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$D2="Presa"').setBackground('#f6d9d6').setRanges([area]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$D2="Non in vendita"').setBackground('#e7e3dc').setFontColor('#8a8178').setRanges([area]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Granata').setFontColor('#8f1a1e').setBold(true).setRanges([sh.getRange(2, C.colore, 30, 1)]).build(),
  ]
  sh.setConditionalFormatRules(regole)

  const larghezze = [56, 96, 70, 130, 190, 130, 210, 120, 130, 72, 96, 220]
  larghezze.forEach((w, i) => sh.setColumnWidth(i + 1, w))
  sh.getRange(1, 1, 31, INTESTAZIONE_FELPE.length).setBorder(true, true, true, true, true, true, '#e5d9bd', SpreadsheetApp.BorderStyle.SOLID)
  sh.setTabColor(BORDEAUX)
}

function creaOrdini(ss) {
  let sh = ss.getSheetByName(FOGLIO_ORDINI)
  if (sh) return
  sh = ss.insertSheet(FOGLIO_ORDINI, 2)
  intestazione(sh, INTESTAZIONE_ORDINI)
  const larghezze = [110, 130, 120, 120, 210, 130, 260, 80, 220, 96]
  larghezze.forEach((w, i) => sh.setColumnWidth(i + 1, w))
  sh.getRange('B:B').setNumberFormat('dd/mm/yyyy HH:mm')
  sh.setTabColor(ORO)
}

function creaImpostazioni(ss) {
  let sh = ss.getSheetByName(FOGLIO_IMPOSTAZIONI)
  if (sh) return
  sh = ss.insertSheet(FOGLIO_IMPOSTAZIONI, 3)
  intestazione(sh, ['Cosa', 'Valore', 'A cosa serve'])
  const righe = [
    ['Prezzo (€)', '', 'Prezzo di una felpa, solo il numero (es. 30). Vuoto = sul sito appare "Prezzo in arrivo".'],
    ['Vendita aperta', 'Sì', 'Sì = si può prenotare dal sito. No = il sito mostra le felpe ma non fa prenotare.'],
    ['Felpe per ordine', 3, 'Quante felpe al massimo in una sola prenotazione.'],
    ['Come pagare', 'Paghi alla consegna, in contanti o con Satispay.', 'Testo mostrato sul sito e nella mail dopo la prenotazione.'],
    ['Contatto', 'gmitorino@gmail.com', 'Per domande: email o numero WhatsApp. Appare sul sito e nella mail.'],
    ['Email avvisi', '', 'Se scrivi un indirizzo, a ogni nuova prenotazione arriva una mail anche lì.'],
  ]
  sh.getRange(2, 1, righe.length, 3).setValues(righe).setVerticalAlignment('middle').setWrap(true)
  sh.getRange(2, 1, righe.length, 1).setFontWeight('bold')
  sh.getRange(2, 2, righe.length, 1).setBackground('#fff8e1')
  sh.getRange(3, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Sì', 'No'], true).build())
  sh.setColumnWidth(1, 150)
  sh.setColumnWidth(2, 300)
  sh.setColumnWidth(3, 460)
  sh.setRowHeights(2, righe.length, 40)
  sh.setTabColor('#a7af92')
}

function creaIstruzioni(ss) {
  let sh = ss.getSheetByName(FOGLIO_ISTRUZIONI)
  if (sh) return
  sh = ss.insertSheet(FOGLIO_ISTRUZIONI, 0)
  const testo = [
    ['GMI Torino · Felpe numerate'],
    [''],
    ['Come si usa questo foglio'],
    ['1. Scheda "Felpe": le 30 felpe, una riga per numero. Correggi Colore e Taglia di ognuna (sono un esempio).'],
    ['2. Quando qualcuno prenota dal sito, la sua riga si riempie da sola: Stato diventa "Presa", con nome, telefono, email e codice.'],
    ['3. Felpe già date a mano (fuori dal sito): scrivi il nome e metti Stato = "Presa". Sul sito il numero appare subito come preso.'],
    ['4. Quando una persona paga, spunta "Pagato" (la riga diventa verde). Quando le consegni la felpa, spunta "Consegnata".'],
    ['5. Una felpa che non si vende: Stato = "Non in vendita" (sul sito non si può scegliere).'],
    ['6. Per liberare una felpa (es. ordine annullato): cancella nome, telefono, email e codice e rimetti Stato = "Disponibile".'],
    [''],
    ['Le altre schede'],
    ['• "Ordini": il registro di tutte le prenotazioni arrivate dal sito, una riga per prenotazione. Non serve toccarlo.'],
    ['• "Impostazioni": prezzo, se la vendita è aperta, come pagare, contatto. Il sito si aggiorna da solo in pochi secondi.'],
    [''],
    ['Colori'],
    ['Rosso chiaro = felpa presa ma non ancora pagata · Verde = presa e pagata · Grigio = non in vendita · Bianco = libera.'],
    [''],
    ['Attenzione: non cambiare l\'ordine delle colonne e non rinominare le schede, altrimenti il sito non le ritrova.'],
  ]
  sh.getRange(1, 1, testo.length, 1).setValues(testo).setWrap(true).setVerticalAlignment('middle')
  sh.setColumnWidth(1, 860)
  sh.getRange(1, 1).setFontSize(20).setFontWeight('bold').setFontColor(BORDEAUX)
  ;[3, 11, 15].forEach((r) => sh.getRange(r, 1).setFontSize(13).setFontWeight('bold').setFontColor(BORDEAUX))
  sh.getRange(18, 1).setFontColor('#a8262b').setFontWeight('bold')
  sh.setRowHeights(4, 6, 30)
  sh.setTabColor(CREMA)
  sh.setHiddenGridlines(true)
}

// ---------- lettura ----------
function impostazioni() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FOGLIO_IMPOSTAZIONI)
  const out = {}
  if (!sh) return out
  sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 2).getValues().forEach(([k, v]) => (out[String(k).trim()] = v))
  const prezzo = Number(String(out['Prezzo (€)'] ?? '').replace(',', '.'))
  return {
    prezzo: prezzo > 0 ? prezzo : null,
    aperta: String(out['Vendita aperta'] ?? 'Sì').trim().toLowerCase() !== 'no',
    max: Math.min(Math.max(Number(out['Felpe per ordine']) || 3, 1), 10),
    pagamento: String(out['Come pagare'] ?? '').trim(),
    contatto: String(out['Contatto'] ?? '').trim(),
    avvisi: String(out['Email avvisi'] ?? '').trim(),
  }
}

function felpe(sh) {
  const n = Math.max(sh.getLastRow() - 1, 0)
  if (!n) return []
  return sh.getRange(2, 1, n, INTESTAZIONE_FELPE.length).getValues().map((r, i) => ({
    riga: i + 2,
    n: Number(r[C.n - 1]),
    colore: String(r[C.colore - 1]).trim(),
    taglia: String(r[C.taglia - 1]).trim(),
    stato: String(r[C.stato - 1]).trim(),
    nome: String(r[C.nome - 1]).trim(),
  })).filter((f) => f.n > 0)
}

// libera = Disponibile, senza nome, con colore e taglia giusti
function statoPubblico(f) {
  if (f.stato === 'Non in vendita' || !COLORI.includes(f.colore) || !TAGLIE.includes(f.taglia)) return 'no'
  if (f.stato === 'Presa' || f.nome) return 'presa'
  return 'libera'
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}

// GET: le felpe (senza dati personali) e le impostazioni pubbliche
function doGet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  const sh = ss.getSheetByName(FOGLIO_FELPE)
  if (!sh) return json({ ok: false, errore: 'foglio-non-pronto' })
  const s = impostazioni()
  return json({
    ok: true,
    aperta: s.aperta,
    prezzo: s.prezzo,
    max: s.max,
    pagamento: s.pagamento,
    contatto: s.contatto,
    felpe: felpe(sh).map((f) => ({ n: f.n, colore: f.colore, taglia: f.taglia, stato: statoPubblico(f) })),
  })
}

// ---------- prenotazione ----------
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

  const lock = LockService.getScriptLock()
  if (!lock.tryLock(20000)) return json({ ok: false, errore: 'occupato' })
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet()
    const sh = ss.getSheetByName(FOGLIO_FELPE)
    const s = impostazioni()
    if (!s.aperta) return json({ ok: false, errore: 'chiusa' })
    if (scelte.length > s.max) return json({ ok: false, errore: 'troppe', max: s.max })

    const tutte = felpe(sh)
    const scelteFelpe = scelte.map((n) => tutte.find((f) => f.n === n))
    const prese = scelte.filter((n, i) => !scelteFelpe[i] || statoPubblico(scelteFelpe[i]) !== 'libera')
    if (prese.length) return json({ ok: false, errore: 'prese', prese })

    const ordini = ss.getSheetByName(FOGLIO_ORDINI)
    const codici = new Set(ordini.getLastRow() > 1 ? ordini.getRange(2, 1, ordini.getLastRow() - 1, 1).getValues().map((r) => String(r[0])) : [])
    const codice = nuovoCodice(codici)
    const ora = new Date()

    scelteFelpe.forEach((f) => {
      sh.getRange(f.riga, C.stato).setValue('Presa')
      sh.getRange(f.riga, C.nome, 1, 5).setValues([[`${nome} ${cognome}`, telefono, email, codice, ora]])
      if (note) sh.getRange(f.riga, C.note).setValue(note)
    })
    const elenco = scelteFelpe.map((f) => `N° ${f.n} · ${f.colore} · ${f.taglia}`).join('\n')
    const totale = s.prezzo ? s.prezzo * scelteFelpe.length : null
    ordini.appendRow([codice, ora, nome, cognome, email, telefono, elenco, totale ?? '', note, 'No'])
    const rigaOrdine = ordini.getLastRow()
    ordini.getRange(rigaOrdine, 1, 1, INTESTAZIONE_ORDINI.length).setVerticalAlignment('top').setWrap(true)
    SpreadsheetApp.flush()

    const ordine = { codice, nome, cognome, email, telefono, note, felpe: scelteFelpe.map((f) => ({ n: f.n, colore: f.colore, taglia: f.taglia })), prezzo: s.prezzo, totale, pagamento: s.pagamento, contatto: s.contatto }
    let mail = false
    try {
      mandaMail(ordine)
      mail = true
      ordini.getRange(rigaOrdine, 10).setValue('Sì')
    } catch (err) {
      ordini.getRange(rigaOrdine, 10).setValue('No: ' + String(err).slice(0, 80))
    }
    if (s.avvisi) {
      try {
        MailApp.sendEmail({ to: s.avvisi, subject: `Nuova prenotazione felpe ${codice}`, body: `${nome} ${cognome} (${email}, ${telefono || 'senza telefono'})\n\n${elenco}\n\nTotale: ${totale ? totale + ' €' : 'prezzo da definire'}${note ? '\nNote: ' + note : ''}` })
      } catch (err) {
        /* l'avviso non è indispensabile */
      }
    }
    return json({ ok: true, codice, data: ora.toISOString(), felpe: ordine.felpe, prezzo: s.prezzo, totale, pagamento: s.pagamento, contatto: s.contatto, mail })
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
  const oggetto = `Felpa GMI Torino · prenotazione ${o.codice}`
  // le risposte vanno all'indirizzo di contatto (Impostazioni), non all'account che possiede il foglio
  const rispondi = (String(o.contatto || '').match(/[^\s@]+@[^\s@]+\.[^\s@]+/) || [])[0]

  // Con la chiave di Resend (Impostazioni progetto → Proprietà script → RESEND_API_KEY) la mail parte da
  // merch@gmitorino.org, con il dominio verificato: non finisce nello spam. Senza chiave parte da questo account Google.
  const chiave = PropertiesService.getScriptProperties().getProperty('RESEND_API_KEY')
  if (chiave) {
    const r = UrlFetchApp.fetch('https://api.resend.com/emails', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + chiave },
      payload: JSON.stringify({ from: MITTENTE, to: [o.email], subject: oggetto, html, text: testo, reply_to: rispondi || undefined }),
      muteHttpExceptions: true,
    })
    if (r.getResponseCode() >= 300) throw new Error('Resend ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 120))
    return
  }
  const mail = { to: o.email, subject: oggetto, htmlBody: html, body: testo, name: 'GMI Torino' }
  if (rispondi) mail.replyTo = rispondi
  MailApp.sendEmail(mail)
}

function provaMail() {
  const me = Session.getActiveUser().getEmail()
  const s = impostazioni()
  mandaMail({ codice: 'GMI-PROVA', nome: 'Prova', cognome: 'GMI', email: me, telefono: '', felpe: [{ n: 7, colore: 'Granata', taglia: 'M' }], prezzo: s.prezzo, totale: s.prezzo, pagamento: s.pagamento, contatto: s.contatto })
  avviso('Mail di prova mandata a ' + me)
}
