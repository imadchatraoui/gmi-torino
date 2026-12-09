/**
 * GMI Torino · Felpe · mail da merch@gmitorino.org con Resend
 *
 * File "resend" del progetto Apps Script del foglio, accanto a merch.gs.
 * Serve il dominio gmitorino.org verificato su resend.com e la chiave in
 * Impostazioni progetto → Proprietà script → RESEND_API_KEY (la chiave sta solo lì, mai nel codice).
 * La prima volta Google chiede di autorizzare le "richieste esterne": consenti. Poi nuova versione del deployment.
 *
 * Senza chiave, o se Resend non risponde, la ricevuta parte comunque dal Gmail del foglio.
 */
const MITTENTE = 'GMI Torino <merch@gmitorino.org>'

// chiamata da mandaMail in merch.gs: true = mandata con Resend, false = la manda il Gmail del foglio
function mandaConResend(o, mail) {
  const chiave = PropertiesService.getScriptProperties().getProperty('RESEND_API_KEY')
  if (!chiave) return false
  try {
    const r = UrlFetchApp.fetch('https://api.resend.com/emails', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + chiave.trim() },
      payload: JSON.stringify({ from: MITTENTE, to: [mail.to], subject: mail.subject, html: mail.htmlBody, text: mail.body, reply_to: mail.replyTo || undefined }),
      muteHttpExceptions: true,
    })
    if (r.getResponseCode() < 300) return true
    console.warn('Resend ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200))
  } catch (err) {
    console.warn('Resend non raggiungibile: ' + err)
  }
  return false
}
