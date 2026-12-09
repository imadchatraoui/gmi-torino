/**
 * GMI Torino · Felpe · mail da merch@gmitorino.org con Resend (FACOLTATIVO)
 *
 * Da aggiungere al progetto Apps Script del foglio SOLO quando Resend è pronto
 * (dominio gmitorino.org verificato su resend.com e chiave in Proprietà script → RESEND_API_KEY).
 * Apps Script → + accanto a "File" → Script → nome "resend" → incolla questo file → Salva.
 * La prima volta Google chiede di autorizzare le "richieste esterne": consenti. Poi nuova versione del deployment.
 *
 * Senza questo file (o senza chiave) le ricevute partono dal Gmail del foglio, come adesso.
 */
const MITTENTE = 'GMI Torino <merch@gmitorino.org>'

// chiamata da mandaMail in merch.gs: true = mandata con Resend, false = usa il Gmail del foglio
function mandaConResend(o, mail) {
  const chiave = PropertiesService.getScriptProperties().getProperty('RESEND_API_KEY')
  if (!chiave) return false
  const r = UrlFetchApp.fetch('https://api.resend.com/emails', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + chiave },
    payload: JSON.stringify({ from: MITTENTE, to: [mail.to], subject: mail.subject, html: mail.htmlBody, text: mail.body, reply_to: mail.replyTo || undefined }),
    muteHttpExceptions: true,
  })
  if (r.getResponseCode() >= 300) throw new Error('Resend ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 120))
  return true
}
