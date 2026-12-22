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

## Ampli e casse

GuitAmp ha tre ampli, tutti modelli **NAM** ([Neural Amp Modeler](https://www.neuralampmodeler.com)):
"fotografie" di ampli veri fatte con una rete neurale.

| Canale | Ampli | Cassa consigliata |
|---|---|---|
| **Clean** | Fender Deluxe Reverb | 1x12 Eminence |
| **Crunch** | Marshall JCM800 | 2x12 Celestion |
| **Lead** | EVH 5153 | 4x12 Mesa |

Come nei plugin "a testate" (per esempio gli Archetype di Neural DSP), ampli e cassa sono
indipendenti: cambiare canale non cambia la cassa, e puoi abbinare qualsiasi cassa a
qualsiasi ampli. Le coppie consigliate sono segnate nel menu **Cassa** e sono già pronte nei
preset di fabbrica.

- **Gain**: quanto spingi l'ampli (5 = il segnale come esce dalla Focusrite, ±18 dB).
  Il carattere del suono dipende soprattutto dall'ampli scelto.
- **Bass / Middle / Treble / Presence** agiscono dopo l'ampli, come un EQ.
- **Microfono → Posizione**: dal centro del cono (più brillante e aggressivo) al bordo
  (più scuro e corposo). **Distanza**: da attaccato alla tela (più bassi, effetto
  prossimità) a circa 30 cm (meno bassi, suono più "aperto"). È una simulazione fatta con
  filtri sopra la IR, non una nuova registrazione.
- **Volume**: ogni ampli viene "ascoltato" una volta con una DI di riferimento e portato
  allo stesso volume, così cambiando canale non ci sono salti.
- **Carica .nam**: puoi aggiungere un quarto ampli da un file scaricato da internet;
  compare come quarto pulsante e resta anche dopo aver ricaricato la pagina.
- **Qualità leggera**: usa metà rete, meno CPU, se senti crepitii.
- Gli ampli sono registrati a **48 kHz**: imposta la Focusrite a 48 kHz in *Configurazione
  MIDI Audio*, altrimenti il timbro cambia un po' (la pagina te lo segnala).
- Se il motore NAM non parte (browser troppo vecchio) GuitAmp usa un ampli di riserva
  più semplice, con gli stessi tre canali.

### Dove trovare modelli .nam gratuiti

- **[TONE3000](https://www.tone3000.com)** (prima si chiamava *ToneHunt*): la libreria più
  grande, centinaia di migliaia di modelli gratuiti di ampli e pedali. Cerca l'ampli che ti
  piace, filtra per formato **NAM**, scarica il file `.nam` (serve un account gratuito).
  - Scegli modelli di tipo **amp** o **preamp** *senza cassa* ("amp only", "no cab", "DI"):
    la cassa la mette GuitAmp. Se il modello è "full rig" (con cassa), spegni la **Cassa**.
  - I modelli *standard* o *A2* suonano meglio; *lite* / *feather* consumano meno CPU.
- Il forum e la community di Neural Amp Modeler su [neuralampmodeler.com](https://www.neuralampmodeler.com).

## Pedaliera

Quattro distorsioni davanti all'ampli, ognuna con le manopole del pedale originale.
Accendile col footswitch (**ON / OFF**) e cambia l'ordine con le frecce ◀ ▶: il segnale
va dalla chitarra ai pedali, da sinistra a destra, e poi nell'ampli.

| Pedale | Ispirato a | Manopole | Per cosa |
|---|---|---|---|
| **Green Screamer** | Ibanez TS808 Tube Screamer | Drive, Tone, Level | Boost davanti al 5153 (Drive 0, Level alto) o overdrive con i medi in avanti |
| **Chainsaw** | Boss HM-2 (made in Japan) | Distortion, Low, High, **Doma**, Level | Il "chainsaw" svedese. **Doma** (in più rispetto all'originale) stringe i bassi e smussa le spinte del Color Mix, senza togliere grinta |
| **Blues Cream** | Marshall Bluesbreaker / King of Tone | Gain, Tone, Volume | Overdrive trasparente, dinamico, si pulisce col volume della chitarra |
| **Ram Fuzz** | Big Muff Pi "Ram's Head" | Sustain, Tone, Volume | Fuzz a muro di sustain, medi scavati col Tone a metà |

I pedali sono ricostruiti dal circuito (filtri, guadagni e diodi dei pedali veri), non
campionati. Level/Volume a 5 = più o meno lo stesso volume della chitarra; sopra spinge
l'ampli. Ci sono preset già pronti (*5153 + Screamer*, *Chainsaw svedese*, *Blues cremoso*,
*Fuzz arrogante*…). I nomi delle marche servono solo a dire a cosa si ispirano i modelli.

## Cosa c'è nella catena

```
Focusrite IN → Input 1/2 → Noise gate → Input gain
  → Pedaliera (4 distorsioni in ordine libero, AudioWorklet sovracampionato 4x)
  → ampli NAM (rete neurale in WebAssembly, AudioWorklet)
    [di riserva: filtro pre-distorsione → 2 WaveShaper, oversampling 4x]
  → Bass / Middle / Treble / Presence → Master
  → Cassa (convoluzione con IR) → Microfono (posizione e distanza) → Delay → Riverbero → Limiter di sicurezza → Focusrite OUT
```

| Controllo | Cosa fa |
|---|---|
| **Clean / Crunch / Lead** | Tre ampli veri (modelli NAM): Deluxe Reverb, JCM800, 5153 |
| **Canale (ingresso)** | *Automatico* usa l'ingresso dove arriva la chitarra (es. Input 2 sulla Scarlett Solo) |
| **Bypass** | Ascolti il segnale diretto della scheda, per confrontarlo con l'ampli |
| **Gate** | Soglia del noise gate (più alta = taglia più rumore, ma anche le code delle note) |
| **Input** | Guadagno in ingresso, da usare se la chitarra arriva troppo debole o forte |
| **Gain** | Quanto spingi l'ampli (più distorsione) |
| **Bass / Middle / Treble / Presence** | Equalizzatore (5 = piatto, ±12 dB) |
| **Master** | Volume generale |
| **Cassa** | Tre IR reali (Eminence, Celestion, Mesa), tre casse sintetiche oppure una tua IR in `.wav` |
| **Microfono** | Posizione (centro/bordo) e distanza del microfono sulla cassa |
| **Delay / Riverbero** | Effetti in uscita, con interruttore On/Off |

Manopole: trascina in verticale (Shift = regolazione fine), usa la rotellina o le frecce,
doppio clic per il valore di default. Le impostazioni e i dispositivi scelti restano
salvati nel browser; con **Salva come…** crei i tuoi preset.

### Usare IR di casse reali

Oltre alle tre IR reali incluse puoi usare le tue: scarica un pacchetto di IR
gratuite (anche su [TONE3000](https://www.tone3000.com), oppure cerca "free guitar cabinet IR"),
poi **Cassa → Carica IR (.wav)**.
L'IR personalizzata non viene salvata tra una sessione e l'altra: va ricaricata.

## Problemi comuni

| Problema | Soluzione |
|---|---|
| Volume basso | Guarda la scritta sotto i meter: se dice "segnale debole", alza il gain sulla Focusrite (o la manopola **Input**). |
| Non sento niente | Controlla che il LED **IN** si muova. Se no, cambia **Canale** (Input 1/2) o ingresso. Controlla il volume cuffie della Focusrite. |
| Sento la chitarra pulita sotto il suono | Spegni il Direct Monitor della Focusrite. |
| Fischi o ronzii | Alza **Gate**, abbassa **Gain** o **Presence**, allontanati dai monitor. |
| Crepitii | Latenza su **Interattiva**, chiudi altre app/schede, ricollega la scheda. Prova anche **Qualità leggera**. |
| Il modello NAM non si carica | Deve essere un file `.nam` (non `.json` di altri formati né un'IR `.wav`). Se il browser è vecchio, aggiorna Chrome. |
| LED rosso su IN | Abbassa il gain sulla Focusrite. |
| LED rosso su OUT | Abbassa **Master** (il limiter evita comunque picchi pericolosi). |
| Errore sul permesso | Chrome → icona a sinistra dell'indirizzo → Microfono: Consenti, poi ricarica. |

## La nuova app

La cartella `app/` contiene la nuova interfaccia, sopra il nuovo motore:
<https://murg-a.github.io/GuitAmp/app/> (in locale, aggiungi `app/` all'indirizzo che apre
`avvia.command`). Prenderà il posto della pagina attuale quando sarà rifinita.

- Un clic su un riquadro della catena apre la sua schermata.
- Manopole: trascina in verticale, **Shift** per la regolazione fine, doppio clic per il valore
  iniziale. La rotellina funziona dopo aver cliccato la manopola.
- Senza chitarra: **Audio → Ingresso → Chitarra registrata**.
- MIDI: **Audio → MIDI → Collega**. Poi clic destro su un comando e **Assegna MIDI**.
- Preset, IR e impostazioni restano nel browser. I preset si esportano e si riaprono come file `.guitamp`.

## Il nuovo motore

La cartella [`core/`](core/README.md) contiene il motore in C++ che sostituirà quello del prototipo, con
Drop Tune, pitch a pedale, due microfoni, EQ, chorus, accordatore e MIDI. Si prova alla pagina
<https://murg-a.github.io/GuitAmp/prova/>: ci sono tutti i parametri, senza grafica. In locale basta
aggiungere `prova/` all'indirizzo che apre `avvia.command`.

## Struttura del progetto

```
index.html              interfaccia
style.css               grafica
core/                   nuovo motore in C++, compilato anche per il browser
app/                    nuova app: interfaccia sopra il nuovo motore
  js/host.js            tutto ciò che dipende dal browser (audio, MIDI, file)
  js/main.js            intestazione, catena, preset, avvio
  js/views.js           le schermate
  js/knob.js            manopole e loro peso
  js/catalog.js         nomi, colori, disposizione
prova/                  pagina di prova del nuovo motore
presets/                preset nel nuovo formato .guitamp
js/main.js              collegamento interfaccia ↔ motore audio, dispositivi, preset
js/amp.js               catena Web Audio (AmpEngine)
js/dsp.js               curve di saturazione, filtri, generazione IR di cassa e riverbero
js/knob.js              componente manopola
js/presets.js           preset di fabbrica e salvataggio preset utente
js/library.js           i tre ampli (modelli NAM) e le IR incluse
worklets/noise-gate.js  noise gate (AudioWorklet)
worklets/pedals.js      pedaliera: modelli circuitali dei 4 pedali (AudioWorklet, 4x)
js/pedals.js            pedali: nomi, manopole, valori di default
vendor/nam/             motore NAM in WebAssembly (neural-amp-modeler-wasm 4.1.0, MIT)
assets/nam/             modelli NAM dei tre ampli
assets/ir/              IR di casse reali incluse
assets/di-reference.wav DI di chitarra usata per pareggiare il volume dei modelli
avvia.command           avvio con doppio clic su macOS
scripts/serve.pl        server locale minimo in Perl (nessuna dipendenza)
```

Crediti: motore NAM e contenuti in `assets/` da [TONE3000](https://github.com/tone-3000/nam-wasm)
(licenza MIT, vedi `vendor/nam/LICENSE` e `assets/CREDITS.md`), basati su
[NeuralAmpModelerCore](https://github.com/sdatkinson/NeuralAmpModelerCore) di Steven Atkinson (MIT).
Per aggiornare il motore: `npm pack neural-amp-modeler-wasm` e copia `dist/index.js`,
`dist/nam-worklet.js` e `dist/nam-engine.wasm` in `vendor/nam/`.

## Progetto e licenza

Visione, decisioni e roadmap sono in [docs/PROGETTO.md](docs/PROGETTO.md).

Il codice di GuitAmp è distribuito con licenza **GNU GPL versione 3** (testo completo in
[LICENSE](LICENSE)). I componenti di terzi in `vendor/` e `assets/` mantengono la loro licenza,
indicata nelle rispettive cartelle.

Per il debug, dalla console di Chrome l'istanza del motore è disponibile come `window.guitamp`.
