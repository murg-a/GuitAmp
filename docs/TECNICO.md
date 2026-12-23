# GuitAmp: documento tecnico

Aggiornato al 22 dicembre 2026.

Questo documento dice **cosa c'è dentro GuitAmp e con quali parametri si controlla**: ampli, casse, pedali, effetti, preset, MIDI e risposta delle manopole. È la base da cui si scrive il core. Visione, decisioni sull'interfaccia e roadmap sono in [PROGETTO.md](PROGETTO.md).

Come leggere le tabelle:

- **C'è**: funziona già nel [prototipo web](../prototipo/). Nel [core](../core/README.md) sono scritte anche le voci **Deciso**.
- **Deciso**: scelto da Andre, ancora da scrivere.
- **Proposta**: scelta tecnica fatta scrivendo questo documento, da confermare o cambiare.

## In breve

- I tre ampli e le tre casse del prototipo arrivano da un repository TONE3000 con licenza MIT. **Per nessuno dei sei file la provenienza è documentata fino in fondo.** Prima di una versione da distribuire va chiarita, o i file vanno sostituiti ([sezione 2](#2-ampli-e-casse-fonti-e-licenze)).
- Il core è una libreria C++ che non sa nulla dell'interfaccia: riceve audio, valori di parametri ed eventi MIDI, e restituisce audio e livelli.
- Ogni controllo ha un identificativo stabile, per esempio `amp.gain`. Interfaccia, preset e MIDI usano tutti lo stesso.
- Il MIDI funziona subito con una mappa predefinita, che si può cambiare muovendo il controllo desiderato.

## 1. Catena del segnale

```
Input ─ Pitch ─ Distorsioni ─ Gate ─ Ampli ─ Cassa ─ EQ ─ Effetti ─ Output ─ Protezione
        │       │                    │       │            │
        │       Green Scream         │       2 microfoni  Slow Tide (chorus)
        │       Blue Drive           │                    Midnight Echo (delay)
        pitch a pedale               Lagoon / Vulcan /    Marble Plate (riverbero)
        Drop Tune                    Eclipse
                Chainsaw Grit
                Wizard Fuzz
```

| Blocco | Canali | Stato | Note |
|---|---|---|---|
| Input | mono | C'è | Sceglie da solo l'ingresso con la chitarra |
| Pitch | mono | Deciso | Prima delle distorsioni: le note si riconoscono meglio sul suono pulito |
| Distorsioni | mono | C'è | Ordine fisso: Green, Blue, Chainsaw, Wizard. Nel prototipo si può ancora cambiare |
| Gate | mono | C'è, da spostare | Vedi sotto |
| Ampli | mono | C'è | Rete NAM, poi toni e Master |
| Cassa | mono | C'è con un microfono | Il secondo microfono è deciso |
| EQ a 8 bande | mono | Deciso | Dopo la cassa |
| Effetti | da mono a stereo | Delay e riverbero ci sono | Il chorus è deciso. Da qui in poi il segnale è stereo |
| Output | stereo | Deciso | Volume finale, separato dal Master dell'ampli |
| Protezione | stereo | C'è | Lineare fino a -3 dBFS, poi arrotonda i picchi. Sempre attiva, non è un controllo |

**Gate.** Nel prototipo ascolta e taglia all'ingresso, quindi non toglie il fruscio aggiunto dai pedali. Nel core *ascolta* la chitarra pulita, dove capisce meglio quando smetti di suonare, e *taglia* appena prima dell'ampli. Il comando è uno solo, nella barra in alto.

## 2. Ampli e casse: fonti e licenze

### 2.1 Cosa usiamo oggi

I file sono identici, byte per byte, a quelli della cartella `library/` di [tone-3000/nam-wasm](https://github.com/tone-3000/nam-wasm/tree/main/library) (confronto SHA-256 del 22 dicembre 2026). Il repository ha [licenza MIT](https://github.com/tone-3000/nam-wasm/blob/main/LICENSE), "Copyright (c) 2026 TONE3000", e descrive la cartella come contenuto open source.

| Uso in GuitAmp | File | Cosa dice la fonte | Autore dichiarato | Rischio |
|---|---|---|---|---|
| **Lagoon** (clean) | `nam/deluxe-a2.nam` | Fender Deluxe Reverb | Nel file: "tone3000" | Medio |
| **Vulcan** (crunch) | `nam/jcm.nam` | Marshall JCM800 | **Nessuno** | Medio |
| **Eclipse** (lead) | `nam/5153.nam` | EVH 5153 con boost | [pipppriss](https://www.tone3000.com/pipppriss) | Basso |
| Cassa per Lagoon | `ir/eminence.wav` | "Eminence Governor" | **Nessuno** | **Alto** |
| Cassa per Vulcan | `ir/celestion.wav` | "Celestion G12 Vintage" | **Nessuno** | **Alto** |
| Cassa per Eclipse | `ir/mesa.wav` | "Mesa 412 OS" | **Nessuno** | **Alto** |
| Prova del volume | `di-reference.wav` | Estratto di "Brit - Guitar.wav" | **Nessuno** | Medio |

### 2.2 Cosa significa

La licenza MIT permette di ridistribuire i file, anche dentro un progetto GPLv3: la Free Software Foundation la considera [compatibile](https://www.gnu.org/licenses/license-list.html). Vale però solo se chi l'ha applicata ne aveva il diritto. Il 23 dicembre 2026 abbiamo ripetuto la ricerca con le sole fonti pubbliche: metadati, storia del repository, pagine di TONE3000 e confronto del suono tra le versioni dei file.

| File | Accertato | Probabile | Ignoto |
|---|---|---|---|
| **Eclipse** | L'originale è di pipppriss: il nome interno `EVH5150+KIY_NAM-vs-ToneX_T3000` è lo stesso di un file sulla [sua pagina](https://www.tone3000.com/tones/evh5150-iii-king-in-yellow-nam-vs-tonex-v110-36440). TONE3000 lo [ringrazia pubblicamente](https://www.tone3000.com/blog/introducing-the-nam-web-player) per aver contribuito con un modello di EVH 5153 | Il file attuale è lo stesso suono riaddestrato in A2 (differenza 1,4%). Il contributo vale come permesso, sotto la licenza MIT del repository | Un consenso scritto da lui: la sua pagina riporta la licenza T3K |
| **Lagoon** | Stesso suono (differenza 0,4%) del `deluxe.nam` presente nel repository da luglio 2025 | | Chi ha fatto la cattura |
| **Vulcan** | Non è la cattura del 2023 che c'era prima: il file è stato sostituito il 27 ottobre 2026 ("fix jcm") e il suono è diverso (differenza 38%) | | Chi ha fatto la cattura attuale, e quella precedente |
| **Le tre casse** | Caricate insieme a luglio 2025, senza autore nei file né nel repository | Per Celestion un indizio, non una prova: 24 bit, 48 kHz e 500 ms sono [uno dei formati](https://celestion.com/our-news/celestion-introduces-their-revolutionary-line-of-impulse-responses-irs/) delle IR commerciali di Celestion | Autore e origine di tutte e tre |

La differenza è l'energia dello scarto tra i due suoni, a parità di volume, misurata sulla DI di prova.

Le IR sono la parte più delicata: [Eminence](https://eminence.com/products/big-ben-15-guitar-impulse-response) e Celestion vendono quelle dei propri coni, e la [policy di TONE3000](https://tone3000.com/policy) ricorda che le IR commerciali in genere non si possono ridistribuire.

Questa è una verifica delle fonti, non un parere legale.

**La fonte non conferma nemmeno le misure delle casse.** Solo "Mesa 412" indica quattro coni. "1x12 Eminence" e "2x12 Celestion" sono etichette nate nel prototipo.

### 2.3 Cosa fare prima di distribuire

1. **Chiedere a TONE3000**, con una issue nel loro repository, autore e origine dei file, Eclipse escluso. In alternativa, passare direttamente alla sostituzione.
2. **Sostituire** ciò che resta senza risposta. Questo punto blocca la prima versione installabile, non il lavoro sul core.

**Un sostituto trovato per la cassa Mesa.** [Mesa/Boogie 2x12 Vintage 30 di Dark Days](https://www.tone3000.com/tones/messa-boogie-2x12-vintage-30-dark-days-82664) ha licenza **CC BY 4.0**: si può ridistribuire citando l'autore. Contiene 13 IR a 48 kHz registrate con un microfono dinamico (Sennheiser MD421) in posizioni diverse: centro, cono e bordo, a contatto con la tela, a 1 e a 2 pollici. Permetterebbe quindi di spostare il microfono tra registrazioni vere, non solo con i filtri. È però una 2x12, non una 4x12, e il suono va confrontato a orecchio con quello attuale.

Citazione richiesta: *Mesa 2x12 V30 impulse responses by Dark Days, https://darkdays.net (CC BY 4.0)*, indicando se i file sono stati modificati.

**Per gli ampli c'è una strada da provare.** Le catture di Deluxe, JCM800 e 5150 III controllate su TONE3000 hanno tutte licenza T3K. Esiste però [NAM_models](https://github.com/pelennor2170/NAM_models), una raccolta di 259 catture della comunità NAM, dichiarata sotto **GPLv3** e con il nome dell'autore in ogni file. Non contiene un Deluxe Reverb né un JCM800, ma ha un Fender Twin (pulito), vari Marshall JCM900 e JCM2000 (crunch) e alcuni 5150 (lead). Sono modelli A1 del 2023: il motore attuale legge solo gli A2, quindi andrebbe esteso o i modelli riaddestrati. Nessuno di questi file coincide con i nostri. La strada più sicura nel lungo periodo è fare catture nostre, o riceverle da chi le ha fatte con una licenza scritta.

### 2.4 Regola per i nuovi file

Un NAM o una IR entra nel repo solo se in `assets/CREDITS.md` ci sono **autore, link alla fonte, licenza, data del controllo e SHA-256**.

| Licenza | Si può includere? |
|---|---|
| CC0, MIT | Sì |
| CC BY | Sì, con la citazione |
| CC BY-NC, CC BY-ND e varianti | No: limitano uso commerciale o modifiche, e chi riceve GuitAmp deve poter fare entrambe le cose |
| T3K | No, senza permesso scritto dell'autore |
| "Gratis", senza licenza | No |

Le API di TONE3000 non aggirano il problema: [i termini](https://www.tone3000.com/api/terms) vietano di includere il catalogo in un prodotto senza permesso.

**Niente file `.nam` dell'utente.** Andre ha deciso che GuitAmp offre solo gli ampli scelti e curati dal progetto. Il pulsante "Carica .nam" del prototipo quindi sparisce.

**Le IR dell'utente invece sì**, in formato `.wav`: c'è più varietà e la cassa pesa molto sul suono (scelta di Andre). Restano sul suo computer e non entrano nel repo.

### 2.5 Dati tecnici

**Ampli.** Tutti e tre sono modelli NAM A2 (`SlimmableContainer`, formato 0.7.0) addestrati a 48 kHz. Ogni file contiene due reti:

| Rete | Pesi | Uso |
|---|---|---|
| Completa | 12.146 | Predefinita |
| Leggera | 1.871 | Qualità leggera, per computer lenti |

- **Frequenza.** Fuori da 48 kHz il timbro cambia. Il browser oggi avvisa soltanto; il core converte a 48 kHz intorno alla rete, con circa 0,8 ms di ritardo in più.
- **Livello.** Ogni modello viene misurato con la DI di prova e portato a -17 dB RMS, con una correzione massima di ±24 dB. Gli ampli sono solo quelli inclusi, quindi il core usa valori già calcolati (`guitamp-render --measure` li rifà): niente misura all'avvio.
- **Eclipse contiene già un boost** davanti all'ampli. Aggiungere Green Scream significa metterne un secondo.

**Casse.**

| File | Frequenza | Durata |
|---|---|---|
| `celestion.wav` | 48 kHz | 500 ms |
| `eminence.wav` | 44,1 kHz | 200 ms |
| `mesa.wav` | 48 kHz | 189 ms |

Tutte sono mono. Il motore usa al massimo il primo secondo e porta ogni IR a energia unitaria, così cambiando cassa il volume resta simile.

### 2.6 Software di terzi

| Componente | Uso | Licenza |
|---|---|---|
| [neural-amp-modeler-wasm](https://github.com/tone-3000/nam-wasm) 4.1.0 | Motore NAM del prototipo web | MIT |
| [nam-a2-engine](https://github.com/tone-3000/nam-a2-engine) | Motore A2 in C senza dipendenze: è quello del core (versione 2.1.0) | MIT |
| [NeuralAmpModelerCore](https://github.com/sdatkinson/NeuralAmpModelerCore) | Motore NAM di riferimento, per i controlli automatici | MIT |
| [Signalsmith Stretch](https://github.com/Signalsmith-Audio/signalsmith-stretch) | Provato per il Drop Tune e scartato: serve troppo ritardo | MIT |

Sono tutte compatibili con la GPLv3. Le note di copyright vanno distribuite insieme al programma.

## 3. Pedali ed effetti

### 3.1 Distorsioni

Sono ricostruite dal circuito, non campionate. Lavorano a 4 volte la frequenza della scheda, con un ulteriore filtro contro l'aliasing (ADAA). Nel calcolo 0 dBFS vale 4 volt, così le soglie dei diodi restano quelle reali. Il codice è in `core/src/dsp/Drives.cpp`.

| Nome | Nel codice oggi | Ispirato a | Manopole | Punti da conservare |
|---|---|---|---|---|
| **Green Scream** | Green Screamer, `ts` | Ibanez TS808 | Drive, Tone, Level | Taglio a 720 Hz prima dei diodi, guadagno da 11 a 117, segnale pulito sommato |
| **Blue Drive** | Blues Cream, `bb` | Marshall Bluesbreaker, King of Tone | Gain, Tone, Volume | Taglio a 160 Hz, soglia più alta e una leggera asimmetria |
| **Chainsaw Grit** | Chainsaw, `hm` | Boss HM-2 giapponese | Low, High, Dist, Tight, Level | Due stadi di diodi, risonanze a 87, 960 e 1300 Hz |
| **Wizard Fuzz** | Ram Fuzz, `bm` | Big Muff "Ram's Head" | Sustain, Tone, Volume | Quattro stadi, medi scavati con Tone a metà |

**Tight** è la manopola che nel codice si chiama Doma. A 0 il pedale è come l'originale. Alzandola stringe i bassi, dimezza le spinte di Low e High e smussa gli acuti, senza abbassare il volume.

**Tone di Blue Drive.** Nel prototipo non fa nulla, per un errore: suona sempre come se fosse a 7,3. Nel core funziona. Il preset "Blues cremoso" è stato portato a 7,3, così resta come lo si sentiva.

Per tutti, Level o Volume a 5 lascia circa lo stesso volume della chitarra; a 10 aggiunge 15 dB.

### 3.2 Pitch

| Pedale | Cosa fa | Requisiti |
|---|---|---|
| **Pitch a pedale** (nome da scegliere) | Alza la nota fino a un'ottava seguendo il pedale | Movimento continuo, senza scalini. Va suonato con un pedale d'espressione |
| **Drop Tune** | Abbassa l'accordatura da 1 a 12 semitoni | Polifonico: deve reggere gli accordi, non solo le note singole |

Il Drop Tune deve essere **semplice**: un interruttore e una manopola con i semitoni, nient'altro da regolare. Conta la buona resa. È anche il blocco più difficile: ogni metodo polifonico aggiunge ritardo. L'obiettivo è meno di 15 ms, e zero quando è spento.

**Come funziona.** Una testina rilegge il segnale più lentamente (o più velocemente) e ogni tanto salta, in dissolvenza, in un punto dove l'onda è quasi identica. A ogni pennata, riconosciuta dal colpo di plettro negli acuti anche quando la nota di prima suona ancora, torna subito a un attimo prima del colpo: l'attacco arriva intero e quasi senza ritardo. Il codice è `core/src/dsp/PitchShifter.cpp`, comune ai due pedali.

| Trasposizione | Ritardo medio aggiunto |
|---|---|
| 1 semitono in giù | 6 ms |
| 2 semitoni in giù | 10 ms |
| 5 semitoni in giù | 17 ms |
| 12 semitoni in giù | 21 ms |
| Verso l'alto (pitch a pedale) | 16–24 ms |

Oltre i 2 semitoni il ritardo cresce di proposito. Più si scende più i salti sono fitti, e si sentono come una risonanza: con una corsa più lunga sono un terzo in meno e quelli riusciti male circa la metà.

Scendendo, una nota suonata dopo il silenzio parte con meno di 1 ms di ritardo (misurato a 2 semitoni). Salendo il ritardo è più alto: la testina corre verso il presente e deve tenersi un margine.

Misure sulla DI di prova; verso l'alto su accordi e note sintetici. Su questi ultimi la somiglianza con la nota giusta, scendendo, è vicina a quella di Signalsmith Stretch con 60–120 ms di ritardo, tranne che sulle note singole acute, dove Stretch è migliore. **Il giudizio a orecchio è ancora da dare.**

"[DigiTech Whammy](https://trademarks.justia.com/762/63/digitech-76263842.html)" è un marchio registrato negli Stati Uniti. Nel codice il pedale si chiama `bend`, così il nome visibile si può scegliere dopo. Una proposta è **Sky Bend**, da verificare prima dell'uso. Nell'app web per ora si legge "Pitch Bend", un termine generico.

### 3.3 Effetti

NAM non cattura gli effetti basati sul tempo, quindi questi sono calcolati dal programma.

| Pedale | Tipo | Manopole | Come |
|---|---|---|---|
| **Slow Tide** (nome da confermare) | Chorus | Rate, Depth, Mix | Linea di ritardo modulata, stereo |
| **Midnight Echo** | Delay analogico | Time, Repeats, Mix | Ripetizioni sempre più scure, come nel delay di oggi (taglio a 3,5 kHz) |
| **Marble Plate** | Riverbero a piastra | Decay, Tone, Mix | Calcolato, con lo schema di [Jon Dattorro](https://ccrma.stanford.edu/~dattorro/EffectDesignPart1.pdf) |

La libreria di TONE3000 contiene una IR della piastra EMT 140, ma ha lo stesso problema di provenienza delle casse. Calcolare il riverbero evita il dubbio e permette di muovere Decay e Tone mentre si suona. Volume e timbro sono regolati su quelli del prototipo, entro circa 1 dB. I tempi di Decay dei preset sono aumentati di un quarto, perché la coda si spegne in modo diverso.

### 3.4 Cassa e microfoni

La cassa ha due microfoni virtuali, **dinamico** e **condensatore**, ognuno con posizione e distanza. Un cursore li bilancia. Almeno uno resta sempre acceso.

Le IR attuali sono una registrazione sola per cassa. Posizione, distanza e tipo di microfono sono quindi **simulati con filtri**, non registrati. I due segnali devono restare allineati nel tempo, altrimenti sommandoli il suono si svuota.

Con il **link** acceso, cambiando ampli cambiano anche cassa e microfoni:

| Ampli | Cassa | Dinamico | Condensatore |
|---|---|---|---|
| **Lagoon** | 1x12 Eminence | posizione 2,5, 10 cm | spento |
| **Vulcan** | 2x12 Celestion | posizione 3, 7 cm | spento |
| **Eclipse** | 4x12 Mesa | spento | posizione 2, 8 cm |

Lagoon e Vulcan sono come nel prototipo. Per Eclipse Andre ha scelto il condensatore: a 8 cm e posizione 2 il timbro resta entro 1 dB dal dinamico di prima fino a 7 kHz, con circa 2,5 dB in più sopra. Gli abbinamenti con due microfoni del mockup, provati nel core, toglievano 1–2 dB tra 600 Hz e 5 kHz e Andre li ha trovati peggiori: il secondo microfono si accende a mano.

Posizione 0 è il centro del cono, 10 il bordo. Le modifiche fatte a mano restano abbinate all'ampli finché non si sceglie un preset. Se la cassa di un preset è diversa da quella della tabella, la si ritrova tornando al suo ampli. Con il link spento la cassa non cambia. Sono punti di partenza da regolare a orecchio.

## 4. Parametri

Questa tabella è il contratto tra core, interfacce, preset e MIDI. Regole:

- Un identificativo pubblicato **non cambia più**, anche se cambia il nome sullo schermo.
- Il core usa le unità indicate. Come mostrarle è compito dell'interfaccia.
- Ogni valore fuori intervallo viene riportato al limite più vicino.
- I valori continui si muovono in circa 15 ms, gli interruttori in dissolvenza: niente scatti o click.

### Ingresso, pitch e gate

| Identificativo | Valori | Predefinito | Stato |
|---|---|---|---|
| `input.level` | da -12 a +24 dB | 0 | C'è. Il mockup si ferma a +12: proposta di tenere +24, per le schede con segnale debole |
| `bend.on` | sì / no | no | Deciso |
| `bend.position` | 0–100% | 0 | Deciso |
| `bend.range` | 1–12 semitoni in su | 12 | Proposta |
| `bend.mix` | 0–100% | 100 | Deciso |
| `drop.on` | sì / no | no | Deciso |
| `drop.semitones` | da 0 a 12 in giù, interi | 2 | Deciso, predefinito proposto |
| `gate.on` | sì / no | sì | C'è |
| `gate.threshold` | da -100 a -20 dB | -72 | C'è |

### Distorsioni

| Identificativo | Valori | Predefinito | Stato |
|---|---|---|---|
| `green.on`, `blue.on`, `chainsaw.on`, `wizard.on` | sì / no | no | C'è |
| `green.drive`, `green.tone`, `green.level` | 0–10 | 5, 5, 5 | C'è |
| `blue.gain`, `blue.tone`, `blue.volume` | 0–10 | 4, 5, 5 | C'è |
| `chainsaw.low`, `chainsaw.high` | 0–10 | 7, 7 | C'è |
| `chainsaw.dist`, `chainsaw.tight`, `chainsaw.level` | 0–10 | 6, 0, 5 | C'è |
| `wizard.sustain`, `wizard.tone`, `wizard.volume` | 0–10 | 6, 5, 5 | C'è |

### Ampli

| Identificativo | Valori | Predefinito | Stato |
|---|---|---|---|
| `amp.on` | sì / no | sì | Deciso. Spento, il segnale salta rete, toni e Master |
| `amp.model` | `lagoon`, `vulcan`, `eclipse` | `vulcan` | C'è |
| `amp.gain` | 0–10 (da -18 a +18 dB verso la rete, 5 = 0 dB) | 5 | C'è |
| `amp.bass` | 0–10 (±12 dB, sotto 120 Hz) | 5 | C'è |
| `amp.middle` | 0–10 (±12 dB, a 650 Hz) | 5 | C'è |
| `amp.treble` | 0–10 (±12 dB, sopra 2,5 kHz) | 5 | C'è |
| `amp.presence` | 0–10 (±12 dB, sopra 5 kHz) | 5 | C'è |
| `amp.master` | 0–10 (4 dB per unità, 7 = -4 dB, 0 = muto) | 5 | C'è |

### Cassa

| Identificativo | Valori | Predefinito | Stato |
|---|---|---|---|
| `cab.on` | sì / no | sì | C'è. Spento, il segnale salta IR e microfoni |
| `cab.model` | `eminence`, `celestion`, `mesa`, `user` | `celestion` | C'è. `user` è la IR caricata dall'utente |
| `cab.link` | sì / no | sì | Deciso |
| `cab.dyn.on`, `cab.cond.on` | sì / no | sì, no | Deciso |
| `cab.dyn.position`, `cab.cond.position` | 0–10 (centro–bordo) | 3 e 0,5 | C'è per un microfono |
| `cab.dyn.distance`, `cab.cond.distance` | 1–31 cm | 7 e 18 | C'è per un microfono |
| `cab.blend` | 0–100% di condensatore | 35 | Deciso |

I valori predefiniti sono quelli consigliati per Vulcan.

**Bypass di ampli e cassa.** Sono separati: si può spegnere l'ampli e tenere la cassa, o il contrario, per esempio per usare un ampli o una cassa veri. Il passaggio è in dissolvenza e a volume compensato: -12 dB senza cassa, perché il suono è molto più forte e aspro, e -3,5 dB senza ampli.

### EQ, effetti e uscita

| Identificativo | Valori | Predefinito | Stato |
|---|---|---|---|
| `eq.on` | sì / no | no | Proposta: nel mockup manca un interruttore |
| `eq.80`, `eq.160`, `eq.320`, `eq.640`, `eq.1250`, `eq.2500`, `eq.5000`, `eq.10000` | ±12 dB | 0 | Deciso |
| `chorus.on` | sì / no | no | Deciso |
| `chorus.rate` | 0,1–5 Hz | 0,8 | Deciso, intervallo proposto |
| `chorus.depth`, `chorus.mix` | 0–100% | 50, 40 | Deciso |
| `delay.on` | sì / no | no | C'è |
| `delay.time` | 40–1500 ms | 350 | C'è |
| `delay.repeats` | 0–90% | 30 | C'è |
| `delay.mix` | 0–100% | 25 | C'è |
| `reverb.on` | sì / no | sì | C'è |
| `reverb.decay` | 0,3–6 s | 2,2 | C'è |
| `reverb.tone` | 0–10 (scuro–brillante) | 5 | Deciso |
| `reverb.mix` | 0–100% | 15 | C'è |
| `output.level` | da -44 a +6 dB, minimo = muto | 0 | Deciso, predefinito proposto. I preset di fabbrica escono con picchi tra -12 e -5 dBFS circa, 6 dB sotto il prototipo, per lasciare margine a Gain, Master, pedali ed EQ. Oltre -1 dBFS la protezione finale abbassa il volume, senza distorcere |

### Fuori dai preset

Dipendono dal computer o dal momento, non dal suono: scheda audio, canale d'ingresso, latenza, qualità dei modelli (completa o leggera, confermata da Andre), bypass generale, accordatore e mappa MIDI.

## 5. Confini del core

Il core **fa**: elaborazione audio, parametri, lettura dei preset, interpretazione del MIDI, misura dei livelli e accordatore.

Il core **non fa**: disegnare, aprire la scheda audio, cercare i dispositivi MIDI, leggere file dal disco. Questo spetta a chi lo ospita: la pagina web oggi, l'app per Windows, Mac e Linux poi.

L'interfaccia di programmazione è in [`core/include/guitamp`](../core/include/guitamp): `Engine` è il motore audio, `Controller` gestisce preset, link e MIDI, `capi.h` è la versione in C usata dal browser. Il MIDI si interpreta fuori dal thread audio.

Regole per il thread audio: nessuna allocazione di memoria, nessun lock, nessun accesso a file.

### Controlli automatici

I test sono in `core/tests` e girano a ogni modifica.

| Cosa | Come | Obiettivo | Misurato |
|---|---|---|---|
| Suono dei pedali | Stesso file nella versione JavaScript e in quella C++ | Differenza sotto -80 dB | sotto -280 dB |
| Suono degli ampli | Confronto con il motore NAM di riferimento | Differenza sotto -100 dB | da -116 a -129 dB |
| Web e nativo | Stesso preset, stessa DI, per tutti i preset | Differenza sotto -80 dB | da -127 a -137 dB |
| Latenza del core | Impulso in ingresso, pitch spento, 48 kHz | Meno di 1 ms | sotto 1 ms |
| Carico | Catena completa a 48 kHz, blocchi da 64 | Meno del 30% di un core su un portatile di fascia media | 17% (13% in qualità leggera) sulla macchina di sviluppo; da misurare su un portatile |
| Preset | Salva, ricarica, confronta | Valori identici | identici |

Anche tre preset interi, senza riverbero, sono stati confrontati con il prototipo nel browser: stesso volume, e spettro uguale entro 0,1 dB.

Le prove di suono usano DI a livelli realistici, tra -40 e -20 dBFS: a livelli più alti alcuni difetti passano inosservati.

## 6. Preset

Un preset è un file JSON con estensione `.guitamp`, uguale per ogni interfaccia.

```json
{
  "format": "guitamp-preset",
  "version": 1,
  "name": "Eclipse stretto",
  "author": "",
  "params": {
    "amp.model": "eclipse",
    "amp.gain": 4.5,
    "green.on": true,
    "green.drive": 0,
    "green.level": 8.5
  },
  "files": {}
}
```

- **I parametri mancanti** prendono il valore predefinito. Salvando, si scrivono tutti.
- **I parametri sconosciuti** si ignorano senza errore, ma si conservano se il file viene salvato di nuovo.
- **IR dell'utente.** Con `cab.model` su `user`, `files.ir` contiene `name` e `sha256` della IR, mai il file stesso: potrebbe non essere ridistribuibile. Il programma conserva una copia delle IR caricate, così il preset le ritrova alla riapertura (oggi vanno ricaricate ogni volta). Se la IR manca, usa la cassa consigliata per l'ampli e lo segnala.
- **Link (proposta).** Un preset deve suonare come è stato salvato, quindi i suoi valori di cassa e microfoni vincono sempre. Il link agisce solo quando si cambia ampli a mano. Nel mockup oggi succede il contrario.

### Conversione dei preset attuali

| Oggi | Diventa |
|---|---|
| `channel`: `clean`, `crunch`, `lead` | `amp.model`: `lagoon`, `vulcan`, `eclipse` |
| `inputGain`, `drive`, `mid` | `input.level`, `amp.gain`, `amp.middle` |
| `ts…`, `bb…`, `hm…`, `bm…` | `green.…`, `blue.…`, `chainsaw.…`, `wizard.…` |
| `hmTame` | `chainsaw.tight` |
| `cabModel`: `ir:mesa` | `cab.model`: `mesa` |
| `micPosition`, `micDistance` | `cab.dyn.position`, `cab.dyn.distance` in cm (1 + 3 × valore), condensatore spento |
| `delayFeedback` | `delay.repeats` |
| `pedalOrder` | Eliminato. Chi usava due pedali in un altro ordine sentirà una differenza |
| `namModel`: `custom` | L'ampli del canale scelto. Il file dell'utente non si usa più |
| Casse sintetiche `4x12`, `2x12`, `1x12` | La cassa consigliata per l'ampli |

Il primo preset è **Default**: Eclipse con le manopole a 5, la sua cassa, nessun effetto. Gli altri 13 sono convertiti, in [`presets/`](../presets). Quelli che contenevano un marchio hanno un nome nuovo, **da confermare** (Vulcan spinto, Eclipse stretto, Chainsaw domato, Muro di fuzz): "JCM800 spinto", "5153 + Screamer", "Chainsaw domato (5153)" e "Fuzz + JCM". Lo stesso vale per i nomi delle tre casse sullo schermo, che per ora sono marchi. L'origine resta indicata nella documentazione.

## 7. MIDI

**Obiettivo:** colleghi la pedaliera e funziona. Chi vuole cambia i comandi, ma nessuno è obbligato a farlo.

### 7.1 Mappa predefinita (proposta)

GuitAmp ascolta tutti i canali MIDI.

| Messaggio | Comando |
|---|---|
| **Program Change 0–127** | Preset dal primo al 128° |
| **CC 7** | `output.level` |
| **CC 11** (espressione) | `bend.position` |
| **CC 14** | Ampli: 0–42 Lagoon, 43–85 Vulcan, 86–127 Eclipse |
| **CC 20–25** | Gain, Bass, Middle, Treble, Presence, Master |
| **CC 26, 27** | `gate.threshold`, `input.level` |
| **CC 28, 29, 30** | `delay.time`, `delay.mix`, `reverb.mix` |
| **CC 102, 103** | Pitch a pedale, Drop Tune |
| **CC 104–107** | Green Scream, Blue Drive, Chainsaw Grit, Wizard Fuzz |
| **CC 108, 109** | Gate, EQ |
| **CC 110, 111, 112** | Chorus, delay, riverbero |
| **CC 113** | Tap tempo del delay |
| **CC 114** | Accordatore, con uscita in muto |
| **CC 115, 116** | Preset precedente, successivo |
| **CC 117, 118** | Bypass dell'ampli (`amp.on`), bypass della cassa (`cab.on`) |

I numeri 14, 20–31 e 102–119 non hanno un significato fissato dallo standard MIDI, quindi è raro che un controller li usi per altro.

### 7.2 Comportamento

- **Interruttori.** Da 64 in su acceso, sotto spento. Per i pedali che mandano solo un impulso c'è la modalità "alterna": ogni pressione cambia stato. Tap tempo e cambio preset reagiscono solo al passaggio da sotto a sopra 64.
- **Manopole fisiche.** Dopo un cambio di preset la manopola vera e quella sullo schermo non coincidono. Il valore si muove solo quando la manopola fisica raggiunge quella posizione, così non ci sono salti di volume.
- **Pedali d'espressione.** Agiscono subito, con un movimento ammorbidito che nasconde i 128 scalini del MIDI.
- **Encoder.** Va supportata anche la modalità relativa, per le manopole senza fine corsa.
- **Assegnazione.** Tasto destro su un controllo, "Assegna MIDI", muovi il comando sul controller. Ogni parametro della sezione 4 è assegnabile, con minimo, massimo e verso.
- **Memoria.** La mappa si salva sul computer, legata al nome del controller, e si può esportare. Se il controller viene scollegato e ricollegato torna a funzionare da solo.

### 7.3 Dove funziona

| Piattaforma | Supporto |
|---|---|
| Chrome ed Edge | Sì. Da [Chrome 124](https://developer.chrome.com/blog/web-midi-permission-prompt) il browser chiede il permesso: va richiesto premendo un pulsante, non all'apertura della pagina |
| Firefox | Sì, dalla [versione 108](https://caniuse.com/midi) |
| Safari, anche su iPhone e iPad | [No](https://caniuse.com/midi). Il resto del programma deve funzionare lo stesso |
| App per Windows, Mac e Linux | Tramite il sistema operativo. La libreria si sceglie nella fase di porting |

## 8. Risposta delle manopole

Oggi bastano 150 pixel per tutta la corsa, quindi 1 pixel sposta il valore di quasi 0,07 e la manopola sembra leggera. Andre la vuole più rigida, per precisione e senso di solidità.

| Gesto | Oggi | Proposta |
|---|---|---|
| Trascinamento, corsa completa | 150 px | **300 px** |
| Con Shift | 600 px | **1500 px** |
| Resistenza iniziale | nessuna | I primi **4 px** non muovono nulla, poi parte senza salti |
| Tacca centrale | nessuna | Sul valore predefinito la manopola si ferma per **8 px**. Con Shift la tacca sparisce |
| Inerzia | nessuna | La manopola segue la mano con circa **60 ms** di ritardo morbido, senza oltrepassare il valore |
| Rotellina, uno scatto | 0,5 su 10 | **0,1**; con Shift 0,02. Solo dopo aver cliccato la manopola, così scorrendo la pagina non cambi il suono |
| Frecce | 0,5; con Shift 0,1 | 0,1; con Shift 0,02. Pag su e Pag giù: 1 |
| Doppio clic | valore predefinito | uguale |
| Precisione interna | 0,1 | 0,01, mostrata con un decimale |

- **Il suono segue la manopola che vedi**, inerzia compresa: occhio e orecchio restano d'accordo.
- Le corse valgono in proporzione anche per le manopole in dB, Hz o millisecondi. Per `delay.time`, `chorus.rate` e `reverb.decay` la scala è logaritmica.
- **Il peso riguarda solo mouse, dito e trackpad.** Il MIDI ha già una resistenza vera e passa diretto.
- Con l'opzione di sistema "riduci animazioni" l'inerzia si disattiva.

Andre li ha provati e confermati il 22 dicembre 2026. "Oggi" nella tabella è il prototipo. Nell'app web stanno tutti in `FEEL`, all'inizio di `app/js/knob.js`. I cursori dell'EQ seguono la mano uno a uno, con la stessa resistenza, tacca e inerzia.

## 9. Da decidere

| Domanda | Quando serve |
|---|---|
| Ampli e casse senza provenienza chiara: conferma degli autori o sostituzione? | Prima della versione installabile |
| Nome del pitch a pedale, e conferma di Slow Tide | Prima di mostrarli nel programma |
| Nomi delle casse senza marchi | Con la nuova interfaccia |
| Resa del Drop Tune | Provandolo con la chitarra, nella pagina `prova/` |

## 10. Impronte dei file

SHA-256 dei file in `assets/`, per riconoscere sostituzioni e riprendere le verifiche.

```
d8f4fcde724e33a6eef2a54d69d81ba6af2996ff7395a4dc26e8425cb0f73e98  nam/5153.nam
0ed18bf86d79a132c3d8682d96261dd7f78b7d8613412d3d623e9949c98bd8da  nam/deluxe-a2.nam
3b2f7abf8963f73bf9518b942707fffc5fdea8b54f1091b1c92e12419a7a10bf  nam/jcm.nam
804a74b176a1c4239767a0acda0447e5a8396f84a9a9de9b56db327c7bd4439e  ir/celestion.wav
74c0ed71cd788b252a4b77a7717b304f65cf1bc874277b1bf2995aa2689770de  ir/eminence.wav
50656f74a3f67aed28ff01912d0eb8bb66f3b8b769f7b56f6fbce04dd2096182  ir/mesa.wav
9240230de168a6c72bd3f9287e9bed9bfb626f668737038ec912fb63d1045297  di-reference.wav
```
