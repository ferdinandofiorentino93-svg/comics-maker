# Comic-Maker — Topoloni K.O.

Workspace personale per importare tavole, ordinarle in sequenza, annotare sceneggiatura e dialoghi, ricevere suggerimenti editoriali di base ed esportare un archivio ZIP.

## Avvio in locale

Apri un terminale nella cartella del progetto ed esegui:

```bash
python -m http.server 8000
```

Poi visita `http://localhost:8000` nel browser.

In alternativa puoi usare qualsiasi server statico locale. È preferibile non aprire `index.html` direttamente con `file://`, perché alcuni browser limitano IndexedDB.

## Funzioni incluse

- Importazione di una o più immagini (incluse tavole generate con ChatGPT).
- Pagine vuote per preparare la sceneggiatura prima dell'illustrazione.
- Riordino con trascinamento oppure con i pulsanti su/giù.
- Titolo, capitolo, funzione narrativa, sceneggiatura e numero di vignette per pagina.
- Schemi di composizione: cinematografica, classica, azione e splash page.
- Revisione euristica locale di dialoghi, punteggiatura, ripetizioni, densità dei balloon e ritmo.
- Salvataggio automatico nel browser tramite IndexedDB.
- Backup JSON e archivio ZIP con immagini numerate, `sequenza.json`, `sceneggiatura.md` e `LEGGIMI.txt`.
- Pubblicazione diretta nella biblioteca pubblica di Topoloni K.O.: Comic-Maker prepara lo ZIP, lo verifica e trasferisce le pagine e i metadati nella repository `ferdinandofiorentino93-svg/Topoloni-K.O.`.

## Privacy e limiti

Questa versione è un workspace locale: il progetto e le immagini restano nel browser del dispositivo e non vengono caricati su un server durante il normale lavoro. Il repository GitHub `comics-maker` è privato. Non pubblicare questa app su un hosting pubblico senza aggiungere autenticazione e protezione degli asset.

La pubblicazione su Topoloni K.O. è un'azione esplicita, attivata dal pulsante **Pubblica capitolo**. Richiede un GitHub Fine-grained Personal Access Token limitato al solo repository `Topoloni-K.O.` con **Contents: Read and write**. Il token è tenuto soltanto in memoria durante l'operazione, non viene incluso nel backup, nell'archivio ZIP o nel salvataggio IndexedDB e viene cancellato dal campo al termine o alla chiusura della finestra. Non inserirlo in dispositivi condivisi o non fidati.

La funzione genera uno ZIP della sequenza corrente, estrae le tavole supportate (JPG, JPEG, PNG, WEBP, GIF), rispetta i limiti della biblioteca (80 MB complessivi, 20 MB per tavola), carica i file in `chapters/<slug>/`, crea `chapter.json` e aggiorna `chapters/index.json`. Le pagine senza immagine e i formati non supportati non vengono pubblicati. Il sito pubblico si aggiorna tramite il workflow GitHub Pages già presente nella repository di destinazione. L'upload diretto richiede una connessione internet e un browser in grado di raggiungere `api.github.com`.

Il pulsante “Genera con ChatGPT” apre ChatGPT in una nuova scheda. L'app non può utilizzare direttamente l'abbonamento ChatGPT o il suo generatore immagini come se fosse una API integrata. Il flusso previsto è: genera la tavola in ChatGPT, scarica l'immagine e importala in Comic-Maker. Un'integrazione automatica con le API OpenAI richiederebbe una chiave API separata e un backend che la custodisca; la fatturazione API è distinta dall'abbonamento ChatGPT.

I suggerimenti grammaticali di questa prima versione sono controlli euristici, non un correttore professionale né un modello linguistico. Le indicazioni di regia sono linee guida editoriali da adattare allo stile di Topoloni K.O.

## Prossimi sviluppi consigliati

1. Editor visuale per spostare e ridimensionare vignette, balloon e didascalie direttamente sulla tavola.
2. Libreria personaggi con schede, palette, riferimenti visivi e prompt ricorrenti.
3. Generatore di storyboard e prompt per tavola a partire dalla sceneggiatura.
4. Revisione linguistica AI tramite backend protetto e chiave API personale.
5. Autenticazione e archivio cloud privato per lavorare su più dispositivi.


## Installazione su smartphone (PWA)

Comic-Maker include un web app manifest, icone Android/iOS, un Service Worker e una modalità offline per l'app shell. Una volta servita da un indirizzo HTTPS, può essere aggiunta alla schermata Home e aperta a schermo intero.

- Android: apri il sito con Chrome o Samsung Internet e scegli **Installa app** o **Aggiungi a schermata Home**.
- iPhone/iPad: apri il sito in Safari, tocca **Condividi** e scegli **Aggiungi alla schermata Home**.
- Dopo il primo caricamento, lo studio e le risorse principali restano nella cache del browser. Modificare, riordinare e creare lo ZIP funziona offline; pubblicare un capitolo richiede internet.
- I dati restano locali al dispositivo. Usa Backup JSON e Ripristina per trasferire un progetto su un altro telefono.

### Importante: hosting e privacy

La repository sorgente rimane privata. Per installare una PWA serve però un'origine HTTPS raggiungibile dal telefono. GitHub Pages è disponibile per repository private solo con piani GitHub Pro/Team/Enterprise, ma il sito Pages è pubblico anche quando la repository sorgente è privata (la visibilità privata del sito è riservata a GitHub Enterprise Cloud). Non attivare il deploy pubblico senza prima decidere se l'accesso pubblico al programma è accettabile; in alternativa serve un hosting con accesso protetto.


## Scheda unica: preparazione completa della tavola

Ogni tavola si gestisce da un'unica scheda. Nello stesso spazio trovi titolo e sceneggiatura, numero e struttura delle vignette, regia, inquadrature, composizione, continuità visiva e controllo di leggibilità dei dialoghi.

### Reference visive per la tavola

Puoi caricare fino a 8 immagini per tavola (massimo 12 MB ciascuna) e assegnare a ognuna una categoria:
- **Character design / personaggio**: volto, proporzioni, silhouette, abiti e colori da mantenere.
- **Ambiente / location**: architettura, disposizione dello spazio, atmosfera, luci e arredi.
- **Oggetto / prop**: forma e dettagli di un oggetto da riprodurre.
- **Stile grafico / tecnica**: indicazioni sulla resa visiva, senza trasferire automaticamente personaggi o ambienti.

Ogni immagine può avere un nome e istruzioni dedicate, ad esempio “Ferdi — vista frontale: mantieni volto, felpa e proporzioni; non copiare la posa”. Le immagini e le istruzioni vengono salvate insieme alla tavola, incluse nel backup JSON e nell'archivio ZIP.

Quando premi **Prepara tutta la pagina**, il briefing elenca le reference una per una, indicando tipo, nome, file e istruzioni. Il briefing viene copiato e ChatGPT si apre, ma dovrai allegare manualmente nella chat le stesse immagini. Il prompt spiega a ChatGPT come distinguere il character design dalle reference degli ambienti, degli oggetti e dello stile.

Le scelte tecniche sono accompagnate da spiegazioni in linguaggio semplice e da un esempio concreto. Per esempio, un **campo medio** mostra il personaggio e la sua azione lasciando visibile una parte dell'ambiente; un **primo piano** avvicina il lettore al volto per far leggere un'espressione.

Il controllo grammaticale viene aggiornato mentre scrivi. Un unico pulsante raccoglie sceneggiatura, struttura, regia, reference, controlli grammaticali e continuità con le tavole vicine.

## Accesso personale

Comic-Maker usa Supabase Auth sul progetto Supabase già collegato. L'accesso è consentito esclusivamente all'account autorizzato configurato nel progetto e verificato tramite la tabella `public.comic_maker_access`, protetta da Row Level Security. Non è prevista registrazione libera. La password non è salvata nel codice e il client usa soltanto una chiave Supabase publishable, mai una service-role key.

L'account autorizzato esiste già nel progetto Supabase NostraTopus: l'accesso a Comic-Maker riutilizza le stesse credenziali email/password di quell'account. Il codice dell'app e la chiave publishable sono pubblici; i permessi effettivi vengono verificati dal database.


Per revocare l'accesso in futuro, imposta `enabled = false` per l'utente nella tabella `public.comic_maker_access`. Non inserire mai password o chiavi segrete nel repository.
