# Installare Comic-Maker sul telefono

Comic-Maker è preparato come Progressive Web App (PWA): non serve scaricare un APK dall'esterno o passare da uno store. Dopo che la versione web è pubblicata su un indirizzo HTTPS, il browser può installarla nella schermata Home e aprirla in una finestra dedicata.

## Android (Chrome)

1. Apri l'indirizzo HTTPS di Comic-Maker in Chrome.
2. Attendi che la pagina abbia terminato il primo caricamento.
3. Tocca **Installa app** dentro Comic-Maker, oppure apri il menu ⋮ di Chrome.
4. Scegli **Installa app** o **Aggiungi a schermata Home** e conferma.
5. Avvia Comic-Maker dalla nuova icona.

Su Samsung Internet, apri il menu e scegli l'opzione per aggiungere la pagina alla schermata Home.

## iPhone / iPad

1. Apri l'indirizzo HTTPS di Comic-Maker in Safari.
2. Tocca **Condividi**.
3. Scegli **Aggiungi alla schermata Home**.
4. Conferma il nome Comic-Maker e aggiungi l'icona.

## Dati e backup

- Le tavole e le note sono salvate localmente nel browser/dispositivo tramite IndexedDB.
- L'installazione su un altro telefono non trasferisce automaticamente i dati: usa **Backup JSON** sul dispositivo originale e **Ripristina** sul nuovo.
- La pubblicazione dei capitoli richiede internet e un token GitHub valido.
- Non includere mai il token GitHub nei backup, negli ZIP o nelle immagini.
- Il Service Worker memorizza i file dell'app per riaprire lo studio senza connessione dopo il primo caricamento.

## Requisiti di pubblicazione

La PWA deve essere servita tramite HTTPS (oppure localhost durante lo sviluppo) per poter essere installata e usare il Service Worker. La repository Comic-Maker resta privata. Non pubblicare il suo codice tramite GitHub Pages senza aver prima deciso la visibilità: i siti GitHub Pages sono pubblici anche quando la repository sorgente è privata, salvo le opzioni private disponibili in GitHub Enterprise Cloud.
