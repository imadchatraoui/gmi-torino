// Testi di "Privacy e cookie" e "Accessibilità". Si cambiano qui (IT ed EN).
// Blocchi: { p } paragrafo, { list: [...] } elenco, { storage: true } tabella della memoria del browser.
// Nei testi, {email} diventa il link all'email di GMI Torino.

export const UPDATED = { it: '9 dicembre 2026', en: '9 December 2026' }

export const STORAGE = [
  {
    key: 'gmi-theme, gmi-lang',
    what: { it: 'Tema chiaro/scuro e lingua che hai scelto.', en: 'The light/dark theme and language you chose.' },
    kind: { it: 'Preferenza', en: 'Preference' },
  },
  {
    key: 'gmi-liked, gmi-likes-local',
    what: { it: 'I poke a cui hai messo “mi\u00a0piace”, per ricordarli su questo telefono.', en: 'The poke bowls you liked, to remember them on this phone.' },
    kind: { it: 'Funzione', en: 'Feature' },
  },
  {
    key: 'gmi-intro-seen, gmi-menu-pos',
    what: { it: 'Se hai già visto l’intro (la seconda volta è più breve) e il punto del menu dove eri arrivato.', en: 'Whether you have already seen the intro (it is shorter the second time) and where you were in the menu.' },
    kind: { it: 'Funzione', en: 'Feature' },
  },
  {
    key: 'gmi-reading-view, gmi-reading-size, gmi-reading-font, gmi-reading-space',
    what: { it: 'Come preferisci leggere il testo del reading (lingua, affiancato, grandezza, carattere e spaziatura del testo).', en: 'How you prefer to read the reading text (language, side by side, text size, font and spacing).' },
    kind: { it: 'Preferenza', en: 'Preference' },
  },
  {
    key: 'gmi_merch (cookie)',
    what: {
      it: 'Solo se entri nella pagina delle felpe: la password, per 30 giorni, così non devi riscriverla. La pagina non può leggerla e va solo al nostro server.',
      en: 'Only if you enter the hoodie page: the password, for 30 days, so you do not have to type it again. The page cannot read it and it only goes to our server.',
    },
    kind: { it: 'Tecnico', en: 'Technical' },
  },
  {
    key: 'gmi-merch',
    what: { it: 'Le felpe che hai prenotato da questo telefono (codice e numeri), per rivedere la ricevuta.', en: 'The hoodies you booked from this phone (code and numbers), to see the receipt again.' },
    kind: { it: 'Funzione', en: 'Feature' },
  },
  {
    key: 'gmi-menu-svelato',
    what: { it: 'Il menu del pranzo, dopo che è stato svelato, per riaprirlo anche senza rete.', en: 'The lunch menu, once revealed, to open it again without a connection.' },
    kind: { it: 'Funzione', en: 'Feature' },
  },
  {
    key: 'gmi-torino-v1',
    what: { it: 'Copia delle pagine e delle immagini del sito (service worker), per aprirlo anche senza rete.', en: 'A copy of the site’s pages and images (service worker), to open it without a connection.' },
    kind: { it: 'Tecnico', en: 'Technical' },
  },
]

export const PRIVACY = {
  kicker: { it: 'Note legali', en: 'Legal' },
  title: { it: 'Privacy e cookie', en: 'Privacy and cookies' },
  intro: {
    it: 'In breve: questo sito non ti profila e non mostra pubblicità. Salva sul tuo telefono solo le scelte che fai (tema, lingua, “mi\u00a0piace”), una copia delle pagine per aprirle senza rete e, se entri nella pagina delle felpe, un cookie tecnico con la password.',
    en: 'In short: this site does not profile you and shows no ads. It only saves on your phone the choices you make (theme, language, likes), a copy of the pages to open them offline and, if you enter the hoodie page, a technical cookie with the password.',
  },
  sections: [
    {
      h: { it: 'Quali dati e perché', en: 'Which data and why' },
      blocks: [
        {
          list: [
            {
              it: 'Navigazione. Come ogni sito, il servizio che lo ospita (Vercel) registra per qualche giorno dati tecnici delle visite (indirizzo IP, browser, pagina, ora) per farlo funzionare e proteggerlo da abusi. Base giuridica: legittimo interesse (art. 6.1.f GDPR).',
              en: 'Browsing. Like every website, the hosting service (Vercel) keeps technical visit data for a few days (IP address, browser, page, time) to run the site and protect it from abuse. Legal basis: legitimate interest (Art. 6(1)(f) GDPR).',
            },
            {
              it: '“Mi\u00a0piace” sul menu. Il numero dei “mi\u00a0piace” è anonimo. Per evitare che qualcuno li gonfi, il server usa per circa un minuto un’impronta non reversibile del tuo indirizzo IP, che non viene collegata a te. Base giuridica: legittimo interesse.',
              en: 'Likes on the menu. Like counts are anonymous. To stop anyone inflating them, the server uses an irreversible fingerprint of your IP address for about a minute, which is not linked to you. Legal basis: legitimate interest.',
            },
            {
              it: 'Iscrizioni agli eventi. Avvengono con un modulo Google: i dati che inserisci servono solo a organizzare l’evento. Il modulo ha la sua informativa e vale anche quella di Google.',
              en: 'Event sign-ups. They use a Google form: the data you enter is only used to organise the event. The form has its own notice and Google’s policy applies too.',
            },
            {
              it: 'Contatti. Se ci scrivi via email o Instagram usiamo i tuoi dati solo per risponderti.',
              en: 'Contact. If you write to us by email or Instagram we only use your data to reply.',
            },
          ],
        },
        {
          p: {
            it: 'Statistiche: contiamo le visite in forma anonima con Vercel Web Analytics, che non usa cookie e non permette di riconoscerti. Non vendiamo né cediamo dati a nessuno, non facciamo profilazione e non usiamo pubblicità.',
            en: 'Statistics: we count visits anonymously with Vercel Web Analytics, which uses no cookies and cannot identify you. We do not sell or share data with anyone, we do no profiling and we use no advertising.',
          },
        },
      ],
    },
    {
      id: 'merch',
      h: { it: 'Prenotazione delle felpe', en: 'Hoodie bookings' },
      blocks: [
        {
          p: {
            it: 'Se prenoti una felpa su gmitorino.org/merch ci lasci nome, cognome, email e, se vuoi, telefono e note. Li usiamo solo per questa prenotazione: mandarti la ricevuta via email e accordarci su pagamento e consegna. La ricevuta parte da merch@gmitorino.org tramite Resend, il servizio che spedisce le email del sito (se non risponde, tramite Gmail). I dati sono salvati in un foglio Google di GMI Torino, che vede solo chi organizza la vendita, e li teniamo solo per il tempo necessario a completarla. Base giuridica: la tua richiesta di prenotazione (art. 6.1.b GDPR). Per vederli, correggerli o cancellarli scrivi a gmitorino@gmail.com.',
            en: 'If you book a hoodie on gmitorino.org/merch you give us your name, surname, email and, if you wish, phone and notes. We use them only for this booking: to email you the receipt and to arrange payment and delivery. The receipt is sent from merch@gmitorino.org through Resend, the service that delivers the site’s emails (if it is unavailable, through Gmail). The data is stored in a GMI Torino Google Sheet, seen only by those running the sale, and kept only as long as needed to complete it. Legal basis: your booking request (Art. 6(1)(b) GDPR). To see, correct or delete them, write to gmitorino@gmail.com.',
          },
        },
      ],
    },
    {
      h: { it: 'Cookie e memoria del browser', en: 'Cookies and browser storage' },
      blocks: [
        {
          p: {
            it: 'Il sito usa un solo cookie, tecnico, e solo nella pagina delle felpe. Per il resto usa la memoria del tuo browser solo per queste cose, tutte tecniche o scelte da te, che secondo le linee guida del Garante Privacy (10 giugno 2021) non richiedono consenso: per questo non vedi banner.',
            en: 'The site uses a single, technical cookie, and only on the hoodie page. Otherwise it uses your browser’s storage only for the following, all technical or chosen by you, which under the Italian Data Protection Authority’s guidelines (10 June 2021) need no consent: that is why you see no banner.',
          },
        },
        { storage: true },
        {
          p: {
            it: 'Puoi cancellare tutto quando vuoi dalle impostazioni del browser (cancella dati dei siti). I link a Instagram, Google Maps, Google Moduli e gmitalia.org portano su siti esterni, con le loro regole.',
            en: 'You can delete it all at any time from your browser settings (clear site data). Links to Instagram, Google Maps, Google Forms and gmitalia.org lead to external sites with their own rules.',
          },
        },
      ],
    },

  ],
}
