# GuitAmp

Amp simulator per chitarra che gira nel browser (Web Audio API), pensato per suonare
dal Mac con una scheda audio Focusrite (Scarlett, Clarett, …). Nessuna installazione e
nessuna dipendenza: sono file HTML/JS statici.

## Provalo online (il modo più semplice)

Apri **<https://murg-a.github.io/GuitAmp/>** in Google Chrome: non serve scaricare niente.
Il sito si aggiorna da solo a ogni merge su `main` (ci mette un paio di minuti); per vedere
l'ultima versione ricarica con **Cmd+Shift+R**.

Valgono gli stessi passi per la Focusrite descritti qui sotto (INST, Direct Monitor spento,
cuffie). Per usarla offline o modificare il codice, segui l'avvio in locale.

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

## Cosa c'è nella catena

```
Focusrite IN → Input 1/2 → Noise gate → Input gain → filtro pre-distorsione
  → Stadio 1 (WaveShaper, oversampling 4x) → Stadio 2 (WaveShaper, oversampling 4x)
  → Bass / Middle / Treble / Presence → Master
  → Cassa (convoluzione con IR) → Delay → Riverbero → Limiter di sicurezza → Focusrite OUT
```

| Controllo | Cosa fa |
|---|---|
| **Clean / Crunch / Lead** | Tre canali con saturazione, filtri e spinta sui medi diversi |
| **Canale (ingresso)** | *Automatico* usa l'ingresso dove arriva la chitarra (es. Input 2 sulla Scarlett Solo) |
| **Bypass** | Ascolti il segnale diretto della scheda, per confrontarlo con l'ampli |
| **Gate** | Soglia del noise gate (più alta = taglia più rumore, ma anche le code delle note) |
| **Input** | Guadagno in ingresso, da usare se la chitarra arriva troppo debole o forte |
| **Gain** | Quantità di distorsione del preamp |
| **Bass / Middle / Treble / Presence** | Equalizzatore (5 = piatto, ±12 dB) |
| **Master** | Volume generale |
| **Cassa** | Tre casse simulate (4x12, 2x12, 1x12) oppure una tua IR in `.wav` |
| **Delay / Riverbero** | Effetti in uscita, con interruttore On/Off |

Manopole: trascina in verticale (Shift = regolazione fine), usa la rotellina o le frecce,
doppio clic per il valore di default. Le impostazioni e i dispositivi scelti restano
salvati nel browser; con **Salva come…** crei i tuoi preset.

### Usare IR di casse reali

Le casse integrate sono sintetiche. Con una IR reale il suono migliora molto: scarica un
pacchetto di IR gratuite (cerca "free guitar cabinet IR"), poi **Cassa → Carica IR (.wav)**.
L'IR personalizzata non viene salvata tra una sessione e l'altra: va ricaricata.

## Problemi comuni

| Problema | Soluzione |
|---|---|
| Volume basso | Guarda la scritta sotto i meter: se dice "segnale debole", alza il gain sulla Focusrite (o la manopola **Input**). |
| Non sento niente | Controlla che il LED **IN** si muova. Se no, cambia **Canale** (Input 1/2) o ingresso. Controlla il volume cuffie della Focusrite. |
| Sento la chitarra pulita sotto il suono | Spegni il Direct Monitor della Focusrite. |
| Fischi o ronzii | Alza **Gate**, abbassa **Gain** o **Presence**, allontanati dai monitor. |
| Crepitii | Latenza su **Interattiva**, chiudi altre app/schede, ricollega la scheda. |
| LED rosso su IN | Abbassa il gain sulla Focusrite. |
| LED rosso su OUT | Abbassa **Master** (il limiter evita comunque picchi pericolosi). |
| Errore sul permesso | Chrome → icona a sinistra dell'indirizzo → Microfono: Consenti, poi ricarica. |

## Struttura del progetto

```
index.html              interfaccia
style.css               grafica
js/main.js              collegamento interfaccia ↔ motore audio, dispositivi, preset
js/amp.js               catena Web Audio (AmpEngine)
js/dsp.js               curve di saturazione, filtri, generazione IR di cassa e riverbero
js/knob.js              componente manopola
js/presets.js           preset di fabbrica e salvataggio preset utente
worklets/noise-gate.js  noise gate (AudioWorklet)
avvia.command           avvio con doppio clic su macOS
scripts/serve.pl        server locale minimo in Perl (nessuna dipendenza)
```

Per il debug, dalla console di Chrome l'istanza del motore è disponibile come `window.guitamp`.
