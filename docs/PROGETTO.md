# TALE: il progetto

Cosa vuole essere TALE, cosa è deciso e cosa manca. Il funzionamento è nel [documento tecnico](TECNICO.md).

## Obiettivo

Un amp simulator per chitarra, open source, per Windows, macOS e soprattutto Linux. Amp sim liberi per
Linux esistono già; TALE vuole aggiungere la sensazione di un **prodotto finito**: colleghi la
chitarra, scegli un preset, suoni e funziona. Il riferimento per solidità è Neural DSP, senza la pretesa
di competere.

1. **Plug and play.** Scheda, canale e latenza partono da valori sensati.
2. **Scelte già fatte.** Pochi ampli, pedali e casse, regolati per funzionare insieme.
3. **Solido.** Niente crepitii né salti di volume, comandi che danno un senso di peso.
4. **Un solo motore.** Lo stesso suono nel browser e nelle app.
5. **Aperto davvero.** Codice, modelli e IR devono potersi ridistribuire.

Fuori dal progetto, per ora: plugin per DAW, pedale fisico, catalogo online, account.

## Decisioni

| Tema | Decisione |
|---|---|
| Nome | TALE: Tone, Amp & Loudspeaker Emulator. Fino a dicembre 2026 si chiamava GuitAmp |
| Logo | Cerchi di un cono con la lancetta di una manopola; scritta in Archivo stretto |
| Licenza | GPLv3; i componenti di terzi mantengono la propria |
| Tecnologia | Core in C++, anche in WebAssembly. App native con JUCE e la stessa interfaccia del browser |
| File dell'utente | Le IR si possono caricare, i modelli `.nam` no: gli ampli li sceglie il progetto |
| Marchi | Nessun marchio altrui come nome di un pedale o di un ampli |
| Distorsioni | Ordine fisso: Green Scream, Blue Drive, Chainsaw Grit, Wizard Fuzz |
| Motivi | Ogni pedale ha un motivo a linee ispirato a quello che fa al suono, ripetuto in piccolo nella catena. Quelli degli effetti seguono le manopole |
| Bypass | Separati per ampli e cassa |
| Gate | Uno solo, in alto accanto ai preset |
| Link | Cambiando ampli cambiano cassa e microfoni; le modifiche a mano restano con quell'ampli fino al prossimo preset |
| Preset Default | Eclipse a metà corsa con la sua cassa: cambiando ampli vale come tre preset |
| Drop Tune | Un pedale semplice: interruttore e semitoni |
| Aspetto | Flat e sobrio. Pezzo spento solo bordo, acceso pieno. Rosso solo quando il segnale è al limite |
| Manopole | Rigide e precise. I valori sono confermati e non si cambiano |
| Lingua | Interfaccia inglese di partenza, italiano nelle opzioni, altre lingue più avanti. In inglese anche README e guida all'installazione; gli altri documenti in italiano |
| Versione online | Resta, per provare TALE senza installarlo |

## A che punto siamo

- [x] Core, interfaccia e versione online
- [x] App provata su Linux Mint e su Mac
- [ ] App provata su un PC Windows vero, con una scheda audio
- [ ] MIDI provato con un controller vero
- [ ] Latenza misurata con una scheda vera
- [ ] Provenienza chiarita, o file sostituito, per ogni ampli e cassa ([crediti](../assets/CREDITS.md))
- [ ] Preset di fabbrica: li sceglie Andre, quando ampli e casse sono definitivi
- [ ] Prima versione pubblica, con guida all'installazione e per chi vuole contribuire

**È finita quando**, su ognuno dei tre sistemi, una persona che non conosce il progetto installa TALE
e suona senza aiuto.

## Da decidere

Tutto prima della versione pubblica.

- Nome del pedale di pitch, per ora "Pitch Bend". "Whammy" è un marchio registrato; una proposta è
  "Sky Bend", da verificare.
- Conferma del nome Slow Tide.
- Nomi delle casse, che oggi sono marchi: Eminence, Celestion, Mesa.
- Se tenere i 13 preset attuali, e i nomi nuovi dati a quattro di loro: Pushed Vulcan, Tight Eclipse,
  Tamed chainsaw, Wall of fuzz (in italiano Vulcan spinto, Eclipse stretto, Chainsaw domato, Muro di fuzz).
- Conferma della [mappa MIDI](TECNICO.md#7-midi) di partenza.
- Firma delle app su macOS e Windows, che può avere un costo.

## Come lavoriamo

Le modifiche passano da una pull request verso `main`. Se una decisione cambia, si aggiorna questo
documento nella stessa pull request. Il ramo `versione-stabile-core` è un punto di ritorno: non si tocca.
