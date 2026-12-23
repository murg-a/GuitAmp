# GuitAmp

Amp simulator per chitarra, open source. Oggi gira nel browser: colleghi la chitarra, scegli un
preset e suoni. Le app per Linux, Windows e macOS sono in [roadmap](docs/PROGETTO.md#5-roadmap).

## Provalo online (il modo più semplice)

Apri **<https://murg-a.github.io/GuitAmp/>** in Google Chrome: non serve scaricare niente.
Il sito si aggiorna da solo a ogni merge su `main` (ci mette un paio di minuti); per vedere
l'ultima versione ricarica con **Cmd+Shift+R**.

Valgono gli stessi passi per la Focusrite descritti qui sotto (INST, Direct Monitor spento,
cuffie). Senza chitarra: **Audio → Ingresso → Chitarra registrata**.

> Per chi gestisce il repo: il sito è servito da GitHub Pages
> (*Settings → Pages → Deploy from a branch → `main` / root*). Il file `.nojekyll`
> serve a pubblicare i file così come sono.

## Avvio in locale (Mac)

1. **Collega la chitarra** all'ingresso 1 della Focusrite e premi il tasto **INST**.
   Regola il gain della scheda: l'anello deve restare verde mentre suoni forte (mai rosso).
2. **Spegni il Direct Monitor** della Focusrite (tasto o switch "Direct Monitor"), altrimenti
   in cuffia senti anche la chitarra pulita, senza ampli.
3. **Avvia il server locale.** Il browser permette l'accesso all'ingresso audio solo da
   `http://localhost` (o da https), non aprendo `index.html` con doppio clic.

   - Il modo più semplice: doppio clic su **`avvia.command`**. Si apre il Terminale e poi Chrome.
     Non serve installare niente: il server locale usa Perl, già incluso in macOS
     (`scripts/serve.pl`). Se macOS chiede di installare i *Command Line Tools*, premi pure
     **Annulla**: non servono.
     La prima volta macOS potrebbe bloccare il file: tasto destro → **Apri** → **Apri**.
     Se il doppio clic non fa nulla, apri il Terminale nella cartella e scrivi `bash avvia.command`.
   - Oppure dal Terminale, nella cartella del progetto:

     ```bash
     perl scripts/serve.pl 8000
     ```

     e apri <http://localhost:8000> in **Google Chrome**.
     (Vanno bene anche `python3 -m http.server 8000`, se hai i Command Line Tools,
     o `npx http-server -p 8000` con Node.js.)

4. Metti le cuffie (o abbassa i monitor), premi **Accendi** e consenti l'accesso al microfono.
   GuitAmp seleziona da solo la Focusrite come ingresso e uscita, se la trova.
5. Scegli un preset e suona.

### Browser consigliato

Usa **Google Chrome** (o Edge). È l'unico che permette di scegliere la scheda audio di
**uscita** dalla pagina. Con Safari o Firefox l'uscita è quella di sistema: imposta la
Focusrite in *Impostazioni di Sistema → Suono → Uscita*.

Se il browser non chiede il permesso o non vede l'ingresso, controlla
*Impostazioni di Sistema → Privacy e sicurezza → Microfono* e attiva Chrome.

## Latenza

La pagina mostra una stima della latenza (ingresso + elaborazione + uscita). Per ridurla:

- Lascia **Latenza: Interattiva**. Se senti crepitii o click passa a **Sicura**
  (qualche ms in più); prova **Minima** solo se il Mac regge.
- GuitAmp usa la stessa frequenza di campionamento della Focusrite, così il browser non
  deve ricampionare l'ingresso (una causa tipica di crepitii).
- In *Applicazione Configurazione MIDI Audio* (Audio MIDI Setup) imposta la Focusrite a
  **48 kHz** (o 44,1 kHz), ingresso e uscita alla stessa frequenza.
- Chiudi le altre app che usano l'audio (Zoom, DAW, Spotify).
- Tieni la scheda di Chrome in primo piano: in background il browser può rallentare l'audio.

Nel browser la latenza tipica su Mac è sui 10–25 ms: sufficiente per provare suoni ed
esercitarsi. Per suonare dal vivo con latenza minima serve un plugin nativo (AU/VST).

## Come si usa

```
Input | Pitch | Distorsioni | Ampli =link= Cassa | EQ | Effetti | Output
```

La catena è sempre in alto: un clic su un riquadro apre la sua schermata.

| Sezione | Cosa c'è |
|---|---|
| **Pitch** | Pitch Bend, fino a un'ottava sopra, e Drop tune, per abbassare l'accordatura |
| **Distorsioni** | Green Scream, Blue Drive, Chainsaw Grit, Wizard Fuzz |
| **Ampli** | Lagoon (clean), Vulcan (crunch), Eclipse (lead): modelli [NAM](https://www.neuralampmodeler.com) di ampli veri |
| **Cassa** | Tre casse o una tua IR in `.wav`, con due microfoni da trascinare davanti al cono |
| **EQ** | Otto bande |
| **Effetti** | Slow Tide (chorus), Midnight Echo (delay), Marble Plate (riverbero) |

- **Link**: acceso, cambiando ampli cambiano anche cassa e microfoni.
- **Manopole**: trascina in verticale, **Shift** per la regolazione fine, doppio clic per il valore
  iniziale. La rotellina e le frecce funzionano dopo aver cliccato la manopola.
- **Doppio clic** su un pezzo della catena: lo accende o lo spegne.
- **Gate**: in alto, uno per tutta la catena. Tutto a sinistra è spento.
- **Default** è il preset di partenza: cambia ampli e trovi già la sua cassa e i suoi microfoni.
- **Preset**: clic sul nome per l'elenco. I tuoi si salvano nel browser, insieme alle IR, e si
  esportano come file `.guitamp`.
- **Accorda**: accordatore, con l'uscita in muto.
- **MIDI**: **Audio → MIDI → Collega**. C'è una [mappa già pronta](docs/TECNICO.md#7-midi); per
  cambiarla, clic destro su un comando e **Assegna MIDI**. Con Safari il MIDI non funziona.

## Problemi comuni

| Problema | Soluzione |
|---|---|
| Volume basso | Alza il gain sulla Focusrite, o la manopola **Input**. |
| Non sento niente | Controlla che la barra accanto a **Input** si muova. Se no, apri **Audio** e cambia **Canale** o **Ingresso**. Controlla il volume cuffie della Focusrite. |
| Sento la chitarra pulita sotto il suono | Spegni il Direct Monitor della Focusrite. |
| Fischi o ronzii | Alza **Gate**, abbassa **Gain** o **Presence**, allontanati dai monitor. |
| Crepitii | Latenza su **Interattiva**, chiudi altre app/schede, ricollega la scheda. Prova anche **Audio → Qualità degli ampli → Leggera**. |
| Barra rossa accanto a Input | Abbassa il gain sulla Focusrite. |
| Barra rossa accanto a Output | Abbassa **Output** o **Master** (il limiter evita comunque picchi pericolosi). |
| Errore sul permesso | Chrome → icona a sinistra dell'indirizzo → Microfono: Consenti, poi ricarica. |

## Struttura del progetto

```
index.html              pagina principale
app/                    interfaccia
  js/main.js            avvio: mette insieme i pezzi e passa loro lo stato del motore
  js/presets.js         preset: elenco, salvataggio, file
  js/chain.js           la catena in alto
  js/audio-panel.js     accensione e riquadro Audio
  js/midi-menu.js       clic destro e "Assegna MIDI"
  js/user-irs.js        IR dell'utente
  js/status.js          la riga degli avvisi in basso
  js/views.js           le schermate
  js/knob.js            manopole e loro peso
  js/catalog.js         nomi, colori, disposizione
  js/host.js            tutto ciò che dipende dal browser (audio, MIDI, file)
  js/storage.js         impostazioni, preset e IR salvati nel browser
core/                   motore audio in C++, compilato anche per il browser
presets/                preset di fabbrica
assets/                 modelli NAM, IR di casse e chitarra di prova; library.json dice quale file usa ogni ampli
avvia.command           avvio con doppio clic su macOS
scripts/serve.pl        server locale minimo in Perl (nessuna dipendenza)
```

Il motore è spiegato in [core/README.md](core/README.md), suoni e parametri nel
[documento tecnico](docs/TECNICO.md). Dalla console di Chrome `window.guitamp` dà accesso all'app.

Crediti: contenuti in `assets/` da
[TONE3000](https://github.com/tone-3000/nam-wasm) (MIT, vedi `assets/CREDITS.md`); motore NAM del core
da [nam-a2-engine](https://github.com/tone-3000/nam-a2-engine) (MIT); carattere
[Archivo](https://github.com/Omnibus-Type/Archivo) (OFL, vedi `app/fonts/OFL.txt`).

## Progetto e licenza

Visione, decisioni e roadmap sono in [docs/PROGETTO.md](docs/PROGETTO.md).

Il codice di GuitAmp è distribuito con licenza **GNU GPL versione 3** (testo completo in
[LICENSE](LICENSE)). I componenti di terzi in `core/third_party/`, `app/fonts/` e
`assets/` mantengono la loro licenza, indicata nelle rispettive cartelle.
