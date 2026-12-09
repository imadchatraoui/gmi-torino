# Felpe GMI Torino · come collegare il foglio Google

> **Già fatto (dicembre 2026):** foglio "Felpe GMI Torino" nel Drive di Imad, script pubblicato come app web,
> indirizzo scritto in `api/merch.js` (SCRIPT_URL). Le istruzioni qui sotto servono solo per rifarlo da capo
> (per esempio spostarlo sull'account di GMI Torino): in quel caso cambia SCRIPT_URL o imposta MERCH_SCRIPT_URL su Vercel.
>
> **Versione 4 del foglio (9 dicembre 2026):** nella scheda **Felpe** tre spunte, **Presa**, **Pagata**, **Consegnata**,
> al posto della colonna Stato (togli la spunta Presa = la felpa torna libera sul sito). Chi tocca *Prenota* tiene il
> numero **5 minuti** mentre scrive i dati; intanto per gli altri è "in prenotazione". **Password** della pagina nella
> scheda Impostazioni. Il menu **GMI Merch → Sistema il foglio** passa alla versione nuova e rifà l'aspetto quando si vuole,
> senza perdere dati (anche dalle versioni precedenti, con la colonna Stato).

La pagina **gmitorino.org/merch** mostra le 30 felpe e raccoglie le prenotazioni.
Tutto (felpe, prenotazioni, prezzo) sta in **un foglio Google**: niente database.
Finché il foglio non è collegato, la pagina mostra un'**anteprima** con felpe di esempio e non salva niente.

Ci vogliono circa 10 minuti, una volta sola.

## 1. Crea il foglio

1. Entra nell'account Google di **GMI Torino** (le mail di ricevuta partiranno da questo account).
2. Vai su [sheets.new](https://sheets.new): si apre un foglio nuovo. Chiamalo per esempio *Felpe GMI Torino*.

## 2. Incolla lo script

1. Nel foglio: menu **Estensioni → Apps Script**.
2. Cancella quello che c'è e incolla **tutto** il file `google/merch.gs`.
3. Premi il dischetto **Salva**.

## 3. Prepara il foglio

1. Torna al foglio e **ricarica la pagina**: compare il menu **GMI Merch**.
2. **GMI Merch → Sistema il foglio**.
3. Google chiede di autorizzare lo script (serve per scrivere nel foglio e mandare le mail di ricevuta):
   *Continua → scegli l'account → Avanzate → Vai a … (non sicuro) → Consenti*.
   È normale: lo script è vostro e non è verificato da Google.
4. Ora il foglio ha 5 schede: **Felpe**, **Riepilogo**, **Impostazioni**, **Come si usa**, **Registro**, già colorate e con i menu a tendina.

## 4. Pubblica lo script come app web

1. In Apps Script: **Esegui il deployment → Nuovo deployment**.
2. Accanto a "Seleziona tipo" premi la rotellina e scegli **App web**.
3. *Esegui come*: **Me** · *Chi può accedere*: **Chiunque**. Premi **Esegui il deployment**.
4. Copia l'**URL dell'app web** (finisce con `/exec`).

Il sito legge dallo script solo numero, colore, taglia e se la felpa è libera. Nomi, email e telefoni restano nel foglio.

## 5. Collega il sito (Vercel)

1. Vercel → progetto **gmi-torino** → **Settings → Environment Variables**.
2. Aggiungi `MERCH_SCRIPT_URL` = l'URL copiato al punto 4 (ambiente *Production*).
3. **Deployments** → sull'ultimo deploy, i tre puntini → **Redeploy**.
4. Apri gmitorino.org/merch: la scritta "Anteprima" sparisce e compaiono le felpe del foglio.

## 6. Prima di aprire le vendite

- Scheda **Felpe**: metti **Colore** e **Taglia** veri di ogni numero (adesso ci sono valori di esempio).
  Una felpa senza colore o taglia (cella gialla) sul sito non si può prendere.
- Numeri già dati a mano: spunta **Presa** e scrivi il nome: sul sito compare la barra rossa.
- Scheda **Impostazioni**: scrivi il **Prezzo** (solo il numero), come pagare, il contatto e, se volete, la **Password**.
- **GMI Merch → Prova la mail di riepilogo**: ti arriva la mail che riceveranno le persone.
- Fai una prenotazione di prova dal sito, poi togli la spunta **Presa** a quella felpa: torna libera.

## Tutti i giorni

- Chi ha preso cosa: scheda **Felpe** (una riga per numero). Le prenotazioni dal sito spuntano **Presa** da sole;
  voi spuntate **Pagata** quando pagano e **Consegnata** alla consegna (spunta anche Pagata).
  Colori delle righe: arancione = da pagare · verde = pagata, da consegnare · grigio = consegnata.
- Una prenotazione salta (non viene a prenderla, ha sbagliato numero): togli la spunta **Presa**. La felpa torna libera
  sul sito; i dati vecchi restano barrati finché qualcuno non la riprende.
- I conti: scheda **Riepilogo** (libere, da pagare, soldi incassati, libere per colore e taglia).
- Chiudere le prenotazioni: **Impostazioni → Vendita aperta = No**.
- Le modifiche al foglio arrivano sul sito in pochi secondi (la pagina rilegge le felpe ogni 15 secondi).

## Due persone sullo stesso numero

Chi tocca **Prenota** tiene il numero per **5 minuti**, con il conto alla rovescia, mentre scrive nome ed email.
In quei minuti gli altri lo vedono tratteggiato, con l'orologio ("in prenotazione"), e non possono prenderlo.
Se chiude la pagina o torna indietro, il numero si libera subito; se il tempo finisce, si libera da solo.
Ogni operazione passa da un lucchetto dello script: due persone non possono mai prendere la stessa felpa.
Se qualcosa si incastra: **GMI Merch → Libera i numeri in prenotazione**.

## Password

Nella scheda **Impostazioni**, riga **Password**: quello che scrivete lì è la password per entrare in gmitorino.org/merch
(maiuscole, minuscole e spazi ai lati non contano). Vuota = pagina aperta a tutti. Chi la scrive giusta resta dentro
per 30 giorni da quel telefono; se la cambiate, tutti la devono rimettere. La password sta solo nel foglio: non nel codice
del sito, che è pubblico su GitHub. La foto della felpa e il modello 3D restano file pubblici del sito; quello che la
password protegge sono le felpe, i numeri liberi e le prenotazioni.

## Se cambi lo script

Apps Script → **Esegui il deployment → Gestisci deployment** → matita → *Versione: Nuova versione* → **Esegui il deployment**.
L'URL resta lo stesso: su Vercel non serve cambiare niente.

## Mail

Le ricevute partono gratis dall'account Google del foglio (limite di Google: circa 100 mail al giorno, più che sufficiente).
Se una mail non parte, la prenotazione è salvata lo stesso: nella scheda **Registro** la colonna *Mail inviata* dice "No".

## Pubblicare la pagina

Per ora **/merch** non compare su Google e non è collegata dalla home. Quando volete renderla pubblica:
togliere `noindex` da `merch/index.html` e `Disallow: /merch/` da `src/data/seo.js`, e aggiungere un link dalla home.
Per usare **merch.gmitorino.org**: aggiungere il dominio su Vercel (Settings → Domains) con un record CNAME dal registrar, e un rimando a /merch.

## Mail da merch@gmitorino.org (Resend)

Le ricevute mandate dal Gmail personale finivano nello spam e mostravano a tutti l'indirizzo personale.
Ora partono da **`GMI Torino <merch@gmitorino.org>`** con **Resend** (account di Imad, regione Irlanda,
dominio verificato il 9 dicembre 2026). Le risposte vanno all'indirizzo di contatto scritto in Impostazioni.

- **DNS** (Spaceship → gmitorino.org → **Advanced DNS**): i record di Resend sono TXT `resend._domainkey`
  (la firma DKIM), CNAME `rsend` e CNAME `send` (verso `*.forge.rmta.net`, per l'invio) e TXT `_dmarc`
  (`v=DMARC1; p=none;`). Non toccarli, e non toccare A e `www`, che portano il sito su Vercel.
- **Codice**: `google/merch-resend.gs` è il file `resend` del progetto Apps Script, accanto a `merch.gs`.
- **Chiave**: permesso *Sending access*, solo gmitorino.org. Sta **solo** in Apps Script → Impostazioni progetto
  (rotellina) → **Proprietà script** → `RESEND_API_KEY`. Mai nel codice: il repository è pubblico.
- **Se qualcosa non va**: senza chiave, o se Resend non risponde, la ricevuta parte comunque dal Gmail del
  proprietario del foglio. Il motivo si legge in Apps Script → **Esecuzioni** ("Resend 403: …").
- **Cambiare la chiave**: Resend → API keys → crea la nuova, incollala al posto della vecchia in Proprietà script,
  poi cancella la vecchia su Resend. Non serve ripubblicare lo script.
- **Prova**: nel foglio, menu **GMI Merch → Prova la mail di riepilogo (a te)**.

## La felpa 3D

Il modello `public/merch/felpa.glb` viene da **Tripo** (account di Imad, testo → 3D, felpa oversize con cappuccio e tasca).
L'originale pesava 120 MB (5 milioni di triangoli). È stato preparato con uno script Node (`@gltf-transform`, `meshoptimizer`,
`three-mesh-bvh`): saldatura, semplificazione a 100 mila triangoli, centrata e alta 1 con il davanti verso +Z, normali
morbide (senza le pieghette ribaltate che davano puntini chiari), ombre delle pieghe calcolate una volta per vertice
(occlusione ambientale, 72 raggi) e salvate nel colore dei vertici, compressione meshopt: ~750 KB.
Il colore lo mette il sito (`TINTE` in `src/merch/Hoodie3D.jsx`). Stampa e logo non sono adesivi: il materiale li proietta
sul tessuto, dietro `public/merch/stampa.webp` (dall'SVG originale), davanti il logo GMI Torino piccolo, a destra sopra
la tasca (posizioni in `STAMPA` e `LOGO`). Se il telefono non regge il 3D resta la felpa disegnata.
