# Felpe GMI Torino · come collegare il foglio Google

> **Già fatto (dicembre 2026):** foglio "Felpe GMI Torino" nel Drive di Imad, script pubblicato come app web,
> indirizzo scritto in `api/merch.js` (SCRIPT_URL). Le istruzioni qui sotto servono solo per rifarlo da capo
> (per esempio spostarlo sull'account di GMI Torino): in quel caso cambia SCRIPT_URL o imposta MERCH_SCRIPT_URL su Vercel.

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
2. **GMI Merch → Prepara il foglio (la prima volta)**.
3. Google chiede di autorizzare lo script (serve per scrivere nel foglio e mandare le mail di ricevuta):
   *Continua → scegli l'account → Avanzate → Vai a … (non sicuro) → Consenti*.
   È normale: lo script è vostro e non è verificato da Google.
4. Ora il foglio ha 4 schede: **Istruzioni**, **Felpe**, **Ordini**, **Impostazioni**, già colorate e con i menu a tendina.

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

- Scheda **Felpe**: correggi **Colore** e **Taglia** di ogni numero (adesso ci sono valori di esempio).
- Numeri già dati a mano: scrivi il nome e metti **Stato = Presa** (sul sito compare la barra rossa).
- Scheda **Impostazioni**: scrivi il **Prezzo** (solo il numero), come pagare e il contatto.
- **GMI Merch → Prova la mail di riepilogo**: ti arriva la mail che riceveranno le persone.
- Fai una prenotazione di prova dal sito, poi libera la felpa nel foglio (cancella i dati e rimetti *Disponibile*).

## Tutti i giorni

- Chi ha preso cosa: scheda **Felpe** (una riga per numero).
- Quando qualcuno paga: spunta **Pagato** (la riga diventa verde). Alla consegna: spunta **Consegnata**.
- Chiudere le prenotazioni: **Impostazioni → Vendita aperta = No**.
- Le modifiche al foglio arrivano sul sito in pochi secondi.

## Se cambi lo script

Apps Script → **Esegui il deployment → Gestisci deployment** → matita → *Versione: Nuova versione* → **Esegui il deployment**.
L'URL resta lo stesso: su Vercel non serve cambiare niente.

## Mail

Le ricevute partono gratis dall'account Google del foglio (limite di Google: circa 100 mail al giorno, più che sufficiente).
Se una mail non parte, la prenotazione è salvata lo stesso: nella scheda **Ordini** la colonna *Mail inviata* dice "No".

## Pubblicare la pagina

Per ora **/merch** non compare su Google e non è collegata dalla home. Quando volete renderla pubblica:
togliere `noindex` da `merch/index.html` e `Disallow: /merch/` da `src/data/seo.js`, e aggiungere un link dalla home.
Per usare **merch.gmitorino.org**: aggiungere il dominio su Vercel (Settings → Domains) con un record CNAME dal registrar, e un rimando a /merch.
