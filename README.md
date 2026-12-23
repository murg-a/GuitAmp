# GuitAmp

Amp simulator per chitarra, open source. Colleghi la chitarra, scegli un preset e suoni.

- **Nel browser:** <https://murg-a.github.io/GuitAmp/>, con Google Chrome o Edge. Non serve installare niente.
- **App per Linux, macOS e Windows:** versioni di prova, [come si installano](native/README.md). Hanno
  meno ritardo del browser.

L'interfaccia è in inglese. Per averla in italiano: **Options → Language → Italiano**. Qui i comandi hanno il nome inglese.

## Per cominciare

1. Collega la chitarra alla scheda audio e premi il tasto **INST**. Regola il gain: suonando forte la
   spia non deve mai diventare rossa.
2. Spegni il **Direct Monitor** della scheda, altrimenti senti anche la chitarra senza ampli.
3. Metti le cuffie, premi **Turn on** e consenti l'uso del microfono: per il computer la scheda audio
   è un microfono.

Senza chitarra: **Options → Input → Recorded guitar**.

## Come si usa

```
Input | Pitch | Drives | Amp =link= Cab | EQ | Effects | Output
```

Un clic su un riquadro della catena apre la sua schermata, un doppio clic su un pezzo lo accende o lo spegne.

- **Manopole:** trascina in verticale, con **Shift** per la regolazione fine. Doppio clic per il valore
  iniziale. Rotellina e frecce funzionano dopo aver cliccato la manopola.
- **Link:** cambiando ampli cambiano anche cassa e microfoni.
- **Cab:** trascina i microfoni davanti al cono, o carica una tua IR in `.wav`.
- **Gate:** in alto, uno per tutta la catena. Tutto a sinistra è spento.
- **Preset:** clic sul nome per l'elenco. I tuoi restano sul computer e si esportano come file `.guitamp`.
- **MIDI:** **Options → MIDI → Connect**. C'è una [mappa già pronta](docs/TECNICO.md#7-midi); per cambiarla,
  clic destro su un comando e **Assign MIDI**.

## Problemi comuni

| Problema | Soluzione |
|---|---|
| Non sento niente | Guarda la barra accanto a **Input**. Se è ferma, apri **Options** e cambia **Channel** o **Input** |
| Sento la chitarra pulita sotto il suono | Spegni il Direct Monitor della scheda |
| Crepitii | **Options → Latency → Safe**, o **Amp quality → Light**. Chiudi gli altri programmi che usano l'audio |
| Ritardo | **Latency → Lowest** e scheda a 48 kHz. Nel browser resta comunque più alto che nell'app |
| Fischi o ronzii | Alza **Gate**, abbassa **Gain**, allontanati dai monitor |
| Barra rossa su Input | Abbassa il gain sulla scheda |
| Barra rossa su Output | Abbassa **Output** o **Master** |
| Il browser non vede la scheda | Consenti il microfono per il sito. Su Mac anche in *Impostazioni di Sistema → Privacy e sicurezza → Microfono* |
| Con Safari o Firefox non scelgo l'uscita | Usano quella di sistema. Con Safari non funziona nemmeno il MIDI |

## Per chi sviluppa

```
app/        interfaccia, la stessa nel browser e nelle app
core/       motore audio in C++, compilato anche per il browser
native/     app per Linux, macOS e Windows
presets/    preset di fabbrica
assets/     modelli degli ampli, IR delle casse, chitarra di prova
docs/       progetto e documento tecnico
```

Per avviarlo in locale: doppio clic su `avvia.command` (Mac), oppure `python3 -m http.server 8000` e
poi <http://localhost:8000>. Aprire `index.html` direttamente non basta. Il sito si aggiorna da solo a
ogni unione su `main`.

- [Progetto](docs/PROGETTO.md): obiettivo, decisioni, cosa manca
- [Documento tecnico](docs/TECNICO.md): suoni, parametri, preset, MIDI
- [Motore](core/README.md) · [App native](native/README.md) · [Crediti e provenienza dei file audio](assets/CREDITS.md)

## Licenza

GuitAmp è distribuito con licenza [GNU GPL versione 3](LICENSE). I componenti di terzi in
`core/third_party/`, `app/fonts/` e `assets/` mantengono la loro, indicata nelle rispettive cartelle.
