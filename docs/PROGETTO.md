# GuitAmp: progetto e roadmap

Questo documento dice cosa vuole essere GuitAmp, cosa è già deciso e in che ordine lo costruiamo.
I dettagli tecnici (modelli NAM, IR, pedali, parametri, preset, licenze delle catture) stanno nel
[documento tecnico](TECNICO.md).

Dove trovi **[proposta]**, la scelta non è ancora confermata.

## 1. Il progetto

GuitAmp è un amp simulator per chitarra, open source, per **Windows, macOS e Linux** (Linux Mint e
le altre distribuzioni che installano pacchetti `.deb`). Oggi è un'app che gira nel browser.

L'attenzione principale è per Linux. Gli amp sim liberi ci sono già:
[Guitarix](https://www.linuxlinks.com/guitarix/),
[NeuralBlender](https://sourceforge.net/projects/neuralblender/) e
[AmpForge](https://www.linuxlinks.com/ampforge-guitar-amp-simulator-effects-processor/), per esempio,
caricano anche modelli NAM. GuitAmp vuole aggiungere un'altra cosa: la sensazione di un **prodotto
finito e completo**, con un aspetto curato. Colleghi la chitarra, scegli un preset, suoni e funziona.
Il riferimento per solidità ed efficacia sono plugin commerciali come quelli di Neural DSP, senza
la pretesa di competere con loro.

### Principi

1. **Plug and play.** Si installa, si collega la chitarra e si suona. Scheda audio, canale e
   latenza partono da valori sensati.
2. **Scelte già fatte.** Pochi ampli, pedali e casse, scelti e regolati per funzionare insieme.
   Per questo **non si caricano file `.nam` propri**: gli ampli sono quelli scelti per GuitAmp.
   Le **IR proprie invece sì**: la cassa pesa molto sul suono e la varietà disponibile è grande.
3. **Solido.** Niente crepitii, niente salti di volume, comandi che danno un senso di peso.
4. **Un solo motore.** Il suono è lo stesso nel browser e nelle app, con qualsiasi interfaccia.
5. **Aperto davvero.** Codice, modelli e IR distribuiti con GuitAmp devono avere una licenza che
   permette di ridistribuirli.

### Fuori dal progetto, per ora

- Plugin per DAW (VST3, AU, LV2). Il core separato lascia aperta la strada.
- Versione su pedale fisico.
- Catalogo online di modelli, account, funzioni social.

## 2. Decisioni di base

| Tema | Decisione |
|---|---|
| Licenza | GPLv3 per il codice di GuitAmp. I componenti di terzi mantengono la propria |
| Core | C++: compilato in WebAssembly per il browser, nativo per le app |
| Interfaccia | Separata dal core: legge e scrive solo parametri |
| App native | JUCE: finestra, audio e MIDI nativi, con la stessa interfaccia dell'app web |
| Preset | Un formato unico, valido con ogni interfaccia |
| Controllo | Mouse, tastiera e MIDI (pedaliere e controller) |
| Qualità | Test automatici su suono, latenza e carico del processore |
| Marchi | Nessun marchio altrui come nome di un pedale o di un ampli. "Whammy" va sostituito |

## 3. L'interfaccia da realizzare

Il riferimento è la Versione 5 del
[mockup](https://claude.ai/artifact/E7ANWYfqiKMfoVxNUW1xwm) (per ora privato). Lo stile è flat e sobrio.
È realizzata nella cartella `app/`.

### Catena del segnale

```
Input | Pitch | Distorsioni | Ampli =link= Cassa | EQ | Effetti | Output
```

La catena è sempre in alto e fa da menu: un clic su un riquadro apre la sua schermata.
**Input e Output non sono riquadri**, sono knob da girare direttamente nella catena, con la barra
di livello a sinistra di Input e a destra di Output.

### Sezioni

| Sezione | Contenuto |
|---|---|
| **Pitch** | Pedale tipo whammy (nome da trovare) e drop tune: un pedale semplice per abbassare l'accordatura, con un solo comando per i semitoni |
| **Distorsioni** | Green Scream e Blue Drive a sinistra, Chainsaw Grit e Wizard Fuzz a destra. Ordine fisso, manopole tutte uguali. Chainsaw Grit su due righe: Low, High / Dist, Tight, Level |
| **Ampli** | Lagoon (clean), Vulcan (crunch), Eclipse (lead). Bypass dell'ampli. Le valvole sono accese con l'ampli e si illuminano di più quando si suona |
| **Gate** | Uno solo, nella barra in alto accanto ai preset |
| **Cassa** | Due microfoni da trascinare davanti al cono, un dinamico e un condensatore, con cursore di bilanciamento **[proposta]**. Bypass della cassa (IR), separato da quello dell'ampli. Si può caricare una propria IR in `.wav` |
| **EQ** | EQ a bande in una schermata sua. Nel mockup le bande sono 8 **[proposta]** |
| **Effetti** | Un riquadro unico: chorus (Slow Tide **[proposta]**), delay (Midnight Echo), riverbero (Marble Plate) |
| **Audio** | Un riquadro che si apre e si chiude dal suo pulsante: scheda, canale, latenza e qualità leggera, per i computer meno potenti |
| **Catena** | Un pezzo spento ha solo il bordo del suo colore, acceso è pieno. Le barre di livello diventano rosse solo quando il segnale è al limite |
| **Accordatore** | A tutto schermo, con l'uscita in muto **[proposta]** |

### Link tra ampli e cassa

Un tasto tra i due riquadri. Quando è acceso, cambiando ampli cambiano anche IR e microfoni:

| Ampli | Cassa | Microfoni |
|---|---|---|
| **Lagoon** | 1x12 Eminence | Dinamico, 10 cm |
| **Vulcan** | 2x12 Celestion | Dinamico, 7 cm |
| **Eclipse** | 4x12 Mesa | Condensatore, 8 cm |

Sono punti di partenza, da rifinire a orecchio. Le modifiche fatte a mano restano abbinate a
quell'ampli finché non si sceglie un preset, che riparte da zero. Con il link spento, cassa e
microfoni non si muovono.

Il primo preset, **Default**, è il punto di partenza: Eclipse con le manopole a metà, la 4x12 e il
condensatore. Cambiando ampli si trova la sua cassa con i suoi microfoni, quindi vale come tre preset.

Un doppio clic su un pezzo della catena lo accende o lo spegne.

### Knob con il mouse

I knob devono essere più rigidi di oggi, per regolarli con precisione e perché sembrino solidi.
Oggi bastano 150 pixel di trascinamento per l'intera corsa. Come ottenerlo **[proposta]**:

- una corsa più lunga e una regolazione fine con Shift, con passi più piccoli anche per la rotellina;
- un movimento visivo leggermente smorzato, che dia peso alla manopola;
- nessun ritardo sul suono: il peso riguarda la mano e l'occhio, non l'audio.

I valori stanno nel documento tecnico e si confermano provandoli, nella fase 3.

### MIDI

GuitAmp deve potersi usare senza toccare il mouse:

- ogni parametro ha un identificatore stabile e può essere comandato via MIDI;
- gli interruttori della pedaliera accendono i pedali, i Program Change cambiano preset, il pedale
  d'espressione muove il pitch;
- "MIDI learn": si sceglie un comando, si muove il controller, sono abbinati **[proposta]**;
- una mappa di partenza già pronta, in linea con il plug and play **[proposta]**;
- cambiando preset, un knob fisico non fa saltare il valore: lo riprende quando lo raggiunge
  **[proposta]**.

Nel browser il MIDI funziona con Chrome, Edge e Firefox,
[non con Safari](https://caniuse.com/midi). Nelle app native il limite non c'è.

## 4. Da dove partiamo

| Cosa | Nel prototipo | Da fare |
|---|---|---|
| Ampli | 3 modelli NAM: Clean, Crunch, Lead, più il caricamento di un `.nam` | Nuovi nomi, via il caricamento |
| Bypass | Unico, su tutta la catena | Due separati: ampli e cassa |
| Qualità leggera | Presente | Resta |
| Distorsioni | 4 pedali: Green Screamer, Blues Cream, Chainsaw, Ram Fuzz | Conversione in C++, nuovi nomi, "Doma" diventa "Tight", ordine fisso |
| Cassa | 3 IR reali, 3 sintetiche, IR dell'utente (da ricaricare a ogni sessione), un microfono | Secondo microfono, bilanciamento, link, IR dell'utente che resta salvata **[proposta]** |
| Delay e riverbero | Presenti, generici | Midnight Echo e Marble Plate |
| Noise gate | Presente | Conversione in C++ |
| Preset | Salvati nel browser | Formato unico, importazione ed esportazione |
| Livelli | Barre e guadagno in ingresso | Knob Output |
| Pitch, chorus, EQ a bande, accordatore, MIDI | Assenti | Da sviluppare |

Tutto quello che è in "Da fare" oggi c'è, nell'app web. Il prototipo
non è più nel repository: resta nel ramo [`versione-stabile-core`](https://github.com/murg-a/guitamp/tree/versione-stabile-core).
I test confrontano ancora le distorsioni con la sua uscita, salvata in `core/tests/golden/`.

## 5. Roadmap

Le fasi sono in ordine e senza date. Si passa alla successiva quando la precedente soddisfa la sua
condizione di chiusura.

### Fase 0: prototipo web ✅

Ampli NAM, quattro distorsioni, casse, delay e riverbero nel browser.

### Fase 1: documentazione (in corso)

- [x] Progetto e roadmap (questo documento)
- [x] Licenza GPLv3 nel repository
- [ ] [Documento tecnico](TECNICO.md): NAM, IR, pedali, parametri, formato dei preset, licenze

**Chiusa quando** i due documenti sono approvati.

### Fase 2: core ✅

Il motore audio in C++, senza interfaccia: riceve audio e parametri, restituisce audio. È nella
cartella [`core/`](../core/README.md).

- [x] Struttura del progetto, compilazione nativa e WebAssembly, test automatici a ogni modifica
- [x] Elenco unico dei parametri: identificatore, intervallo, valore iniziale, unità
- [x] Conversione di quanto già esiste: gate, distorsioni, ampli NAM, cassa
- [x] Preset: lettura, scrittura, versione del formato
- [x] Secondo microfono e link tra ampli e cassa
- [x] EQ a bande, chorus, delay, riverbero, livello di uscita
- [x] Pitch e drop tune
- [x] Bypass dell'ampli e della cassa, qualità leggera
- [x] Accordatore
- [x] Comandi MIDI tradotti in parametri

Il **drop tune** ha un obiettivo semplice: abbassare l'accordatura con una buona resa, anche sugli
accordi, e con un gesto solo. È semplice da usare ma è il pezzo più incerto da realizzare, perché
trasporre accordi con poca latenza e senza artefatti è difficile. Le misure sono buone (vedi il
[documento tecnico](TECNICO.md#32-pitch)), manca la prova con la chitarra. Se non convince, esce
dalla prima versione senza bloccare il resto.

**Chiusa quando** l'intera catena gira da riga di comando su un file audio, i test passano su
Windows, macOS e Linux, e ampli e distorsioni suonano come nel prototipo.

### Fase 3: app web ✅

È alla pagina principale del sito; il codice sta in [`app/`](../app/).

- [x] Core in WebAssembly dentro la pagina
- [x] Interfaccia del mockup, collegata ai parametri del core
- [x] Knob più rigidi, provati da Andre
- [x] MIDI nel browser, con "Assegna MIDI" dal tasto destro
- [x] Preset e IR dell'utente salvati nel browser, apertura ed esportazione dei preset
- [x] Prove con chitarra e scheda audio vere (Focusrite)

I preset di fabbrica sono ancora quelli del prototipo, convertiti: si rifanno prima delle app native.

**Chiusa quando** suono e interfaccia convincono e la nuova app sostituisce il prototipo online.

### Fase 4: preparazione al porting

- [x] Misure di carico: il motore è già leggero (vedi [`native/`](../native/README.md#misure))
- [ ] Misure di latenza con una scheda audio vera
- [x] Interfaccia senza dipendenze dal browser per audio, file e MIDI
- [x] Scelta di come costruire le app: JUCE, in [`native/`](../native/README.md)
- [x] Prova su Linux Mint con il pacchetto `.deb`
- [ ] Provenienza chiarita, o file sostituito, per ogni modello NAM e IR distribuito con GuitAmp

Le app riusano l'interfaccia web e fanno girare audio e MIDI in codice nativo, perché la latenza non
dipenda dal browser. Andre le ha provate su Linux Mint e su Mac: funzionano.

**Chiusa quando** una prova su Linux Mint suona con il core nativo e l'interfaccia vera, e ogni modello
e IR incluso ha autore, fonte e licenza noti.

### Preset di fabbrica

Tra la fase 4 e la fase 5, quando ampli e casse sono definitivi: cambiarne uno cambia il suono di
tutti i preset.

- [ ] Scelta dei suoni (li sceglie Andre)
- [ ] Preset rifiniti per la nuova catena

### Fase 5: app native

- [x] Linux: pacchetto `.deb`, provato su Linux Mint
- [ ] Windows: installer. È pronto, manca la prova su un PC vero
- [x] macOS: app, provata su un Mac
- [ ] Prima versione pubblica, con guida all'installazione e per chi vuole contribuire

**Chiusa quando** su ognuno dei tre sistemi una persona che non conosce il progetto installa GuitAmp
e suona senza aiuto.

## 6. Questioni aperte

| Questione | Quando serve |
|---|---|
| Nuovo nome per il pedale tipo whammy | Prima di pubblicarlo |
| Il delay resta analogico (Midnight Echo) o diventa digitale? | Fase 2 |
| Conferma del nome Slow Tide | Prima delle app installabili |
| Marchi nei nomi di casse e preset (Mesa, Celestion, "JCM800 spinto") | Prima delle app installabili |
| Provenienza dei tre modelli NAM e delle tre IR, oggi non documentata fino in fondo (vedi il documento tecnico) | Fase 4, prima delle app installabili |
| Firma delle app su macOS e Windows, che può avere un costo | Fase 5 |

## 7. Come lavoriamo

- Ogni sezione del lavoro ha il suo thread: progetto, documento tecnico, core, app web, porting.
- Le modifiche passano da una pull request verso `main`.
- Se una decisione cambia, si aggiorna questo documento nella stessa pull request.
