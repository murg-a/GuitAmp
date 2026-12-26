# TALE: documento tecnico

Come funziona TALE oggi: catena, suoni, parametri, preset, MIDI e manopole. Nel codice il motore si chiama ancora
`guitamp`, il primo nome del progetto. Obiettivi e decisioni sono
in [PROGETTO.md](PROGETTO.md), il codice del motore in [core/README.md](../core/README.md).

## 1. Catena del segnale

```
Input ─ Pitch Bend ─ Drop Tune ─ Distorsioni ─ Gate ─ Ampli ─ Cassa ─ EQ ─ Chorus ─ Delay ─ Riverbero ─ Output ─ Protezione
```

Il segnale è mono fino all'EQ, stereo dal chorus in poi.

- **Pitch** sta prima delle distorsioni: le note si riconoscono meglio sul suono pulito.
- **Gate** ascolta la chitarra pulita ma taglia subito prima dell'ampli, così toglie anche il fruscio dei pedali. Se le corde vengono fermate chiude in circa un decimo di secondo; se la nota si spegne da sola sfuma piano, senza tagliare la coda.
- **Protezione** è sempre attiva: quando l'uscita supera -1 dBFS abbassa il volume, senza distorcere.

## 2. Ampli e casse

| Ampli | Cattura | Cassa abbinata | Microfono |
|---|---|---|---|
| **Lagoon** (clean) | Fender Deluxe Reverb | 1x12 Eminence | dinamico, posizione 2,5, 10 cm |
| **Vulcan** (crunch) | Marshall JCM800 | 2x12 Celestion | dinamico, posizione 3, 7 cm |
| **Eclipse** (lead) | EVH 5153, con un boost già davanti | 4x12 Mesa | condensatore, posizione 2, 8 cm |

Autori, licenze e dubbi sulla provenienza sono in [`assets/CREDITS.md`](../assets/CREDITS.md). Le misure
delle casse Eminence e Celestion sono etichette nostre: la fonte non le indica.

- **Ampli.** Modelli NAM A2 a 48 kHz, ognuno con una rete completa e una leggera per i computer lenti. Con la
  scheda a un'altra frequenza il core converte, con circa 0,8 ms di ritardo in più.
- **Volume.** Ogni ampli è portato a -17 dB RMS con la chitarra di prova, ogni IR a energia unitaria:
  cambiandoli il volume resta simile.
- **IR.** Mono, al massimo un secondo.
- **Microfoni.** Ogni cassa ha una registrazione sola: posizione, distanza e tipo di microfono sono simulati
  con filtri. I due microfoni restano allineati nel tempo, altrimenti sommandoli il suono si svuota. Almeno
  uno resta sempre acceso.

## 3. Pedali ed effetti

### 3.1 Distorsioni

Ricostruite dal circuito, a 4 volte la frequenza della scheda e con un filtro contro l'aliasing. 0 dBFS vale
4 volt, così le soglie dei diodi sono quelle reali. Level o Volume a 5 lascia circa lo stesso volume, a 10
aggiunge 15 dB.

| Nome | Ispirato a | Carattere |
|---|---|---|
| **Green Scream** | Ibanez TS808 | Taglio a 720 Hz prima dei diodi, segnale pulito sommato |
| **Blue Drive** | Marshall Bluesbreaker, King of Tone | Taglio a 160 Hz, soglia più alta |
| **Chainsaw Grit** | Boss HM-2 giapponese | Due stadi di diodi, risonanze a 87, 960 e 1300 Hz |
| **Wizard Fuzz** | Big Muff "Ram's Head" | Quattro stadi, medi scavati con Tone a metà |

**Tight**, su Chainsaw Grit, a 0 lascia il pedale com'è l'originale. Alzandola stringe i bassi, dimezza le
spinte di Low e High e smussa gli acuti, senza abbassare il volume.

### 3.2 Pitch

Pitch Bend alza la nota fino a un'ottava, Drop Tune abbassa l'accordatura da 1 a 12 semitoni, anche sugli
accordi. Usano lo stesso metodo: una testina rilegge il segnale più piano o più in fretta e ogni tanto
salta, in dissolvenza, dove l'onda è quasi identica. A ogni pennata torna a un attimo prima del colpo, così
l'attacco arriva intero.

| Trasposizione | Ritardo medio aggiunto |
|---|---|
| 1 semitono in giù | 6 ms |
| 2 semitoni in giù | 10 ms |
| 5 semitoni in giù | 17 ms |
| 12 semitoni in giù | 21 ms |
| Verso l'alto | 16–24 ms |

Oltre i 2 semitoni il ritardo cresce di proposito: salti meno fitti risuonano meno. Signalsmith Stretch è
stato provato e scartato, perché ha bisogno di 60–120 ms.

### 3.3 Effetti

| Pedale | Tipo | Come |
|---|---|---|
| **Slow Tide** | Chorus | Linea di ritardo modulata, stereo |
| **Midnight Echo** | Delay analogico | Ripetizioni sempre più scure, taglio a 3,5 kHz |
| **Marble Plate** | Riverbero a piastra | Calcolato, schema di [Jon Dattorro](https://ccrma.stanford.edu/~dattorro/EffectDesignPart1.pdf): nessuna IR di terzi |

## 4. Parametri

È il contratto tra core, interfaccia, preset e MIDI. L'elenco nel codice è `core/src/Params.cpp`.

- Un identificativo pubblicato **non cambia più**, anche se cambia il nome sullo schermo.
- Un valore fuori intervallo viene riportato al limite più vicino.
- I valori continui si muovono in circa 15 ms, gli interruttori in dissolvenza: niente scatti.

### Ingresso, pitch e gate

| Identificativo | Valori | Predefinito |
|---|---|---|
| `input.level` | da -12 a +24 dB | 0 |
| `bend.on` | sì / no | no |
| `bend.position` | 0–100% | 0 |
| `bend.range` | 1–12 semitoni in su | 12 |
| `bend.mix` | 0–100% | 100 |
| `drop.on` | sì / no | no |
| `drop.semitones` | da 0 a 12 in giù, interi | 2 |
| `gate.on` | sì / no | sì |
| `gate.threshold` | da -100 a -20 dB | -72 |

### Distorsioni

| Identificativo | Valori | Predefinito |
|---|---|---|
| `green.on`, `blue.on`, `chainsaw.on`, `wizard.on` | sì / no | no |
| `green.drive`, `green.tone`, `green.level` | 0–10 | 5, 5, 5 |
| `blue.gain`, `blue.tone`, `blue.volume` | 0–10 | 4, 5, 5 |
| `chainsaw.low`, `chainsaw.high` | 0–10 | 7, 7 |
| `chainsaw.dist`, `chainsaw.tight`, `chainsaw.level` | 0–10 | 6, 0, 5 |
| `wizard.sustain`, `wizard.tone`, `wizard.volume` | 0–10 | 6, 5, 5 |

### Ampli

| Identificativo | Valori | Predefinito |
|---|---|---|
| `amp.on` | sì / no | sì |
| `amp.model` | `lagoon`, `vulcan`, `eclipse` | `vulcan` |
| `amp.gain` | 0–10 (da -18 a +18 dB verso la rete, 5 = 0 dB) | 5 |
| `amp.bass` | 0–10 (±12 dB, sotto 120 Hz) | 5 |
| `amp.middle` | 0–10 (±12 dB, a 650 Hz) | 5 |
| `amp.treble` | 0–10 (±12 dB, sopra 2,5 kHz) | 5 |
| `amp.presence` | 0–10 (±12 dB, sopra 5 kHz) | 5 |
| `amp.master` | 0–10 (4 dB per unità, 7 = -4 dB, 0 = muto) | 5 |

### Cassa

| Identificativo | Valori | Predefinito |
|---|---|---|
| `cab.on` | sì / no | sì |
| `cab.model` | `eminence`, `celestion`, `mesa`, `user` | `celestion` |
| `cab.link` | sì / no | sì |
| `cab.dyn.on`, `cab.cond.on` | sì / no | sì, no |
| `cab.dyn.position`, `cab.cond.position` | 0–10 (centro–bordo) | 3 e 0,5 |
| `cab.dyn.distance`, `cab.cond.distance` | 1–31 cm | 7 e 18 |
| `cab.blend` | 0–100% di condensatore | 35 |

Senza cassa il segnale scende di 12 dB e senza ampli di 3,5 dB, perché il volume resti simile.

### EQ, effetti e uscita

| Identificativo | Valori | Predefinito |
|---|---|---|
| `eq.on` | sì / no | no |
| `eq.80`, `eq.160`, `eq.320`, `eq.640`, `eq.1250`, `eq.2500`, `eq.5000`, `eq.10000` | ±12 dB | 0 |
| `chorus.on` | sì / no | no |
| `chorus.rate` | 0,1–5 Hz | 0,8 |
| `chorus.depth`, `chorus.mix` | 0–100% | 50, 40 |
| `delay.on` | sì / no | no |
| `delay.time` | 40–1500 ms | 350 |
| `delay.repeats` | 0–90% | 30 |
| `delay.mix` | 0–100% | 25 |
| `reverb.on` | sì / no | sì |
| `reverb.decay` | 0,3–6 s | 2,2 |
| `reverb.tone` | 0–10 (scuro–brillante) | 5 |
| `reverb.mix` | 0–100% | 15 |
| `output.level` | da -44 a +6 dB, minimo = muto | 0 |

### Fuori dai preset

Dipendono dal computer o dal momento: scheda audio, canale, latenza, mappa MIDI, qualità leggera
(`system.light`), bypass generale (`system.bypass`, non ancora nell'interfaccia) e accordatore (`tuner.on`).

## 5. Confini del core

Il core elabora l'audio e gestisce parametri, preset, MIDI, livelli e accordatore. Non disegna, non apre
schede audio o dispositivi MIDI e non legge file: lo fa chi lo ospita, cioè la pagina web o l'app.

Nel thread audio nativo non si alloca memoria, non si aspetta e non si leggono file.

I test girano a ogni modifica:

| Cosa | Limite |
|---|---|
| Distorsioni e ampli, rispetto ai riferimenti salvati | differenza sotto -80 e -100 dB |
| Motore nel browser e motore nativo | differenza sotto -80 dB |
| Ritardo con il pitch spento | meno di 1 ms |
| Interfaccia in un browser vero | preset, manopole, link, IR, MIDI, accensione, lingua |
| Testi dell'interfaccia e messaggi del motore | tradotti tutti, in ogni lingua |

Per giudicare il suono si usano segnali realistici, tra -40 e -20 dBFS: a livelli più alti alcuni difetti
passano inosservati.

## 6. Preset

Un file JSON con estensione `.tale`:

```json
{
  "format": "tale-preset",
  "version": 1,
  "name": "Tight Eclipse",
  "author": "",
  "params": { "amp.model": "eclipse", "amp.gain": 4.5, "green.on": true },
  "files": {}
}
```

- Si aprono anche i file `.guitamp` di prima del cambio di nome (`"format": "guitamp-preset"`).
- I parametri mancanti prendono il valore predefinito. Salvando si scrivono tutti.
- Quelli sconosciuti si ignorano, ma si conservano salvando di nuovo.
- Con una IR dell'utente, `files.ir` contiene solo nome e SHA-256: il file potrebbe non essere
  ridistribuibile. Se la IR non è sul computer suona la cassa dell'ampli, con un avviso.
- I valori del preset vincono sul link, che agisce solo cambiando ampli a mano.

## 7. MIDI

TALE ascolta tutti i canali. La mappa di partenza:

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

- **Interruttori:** da 64 in su acceso, sotto spento. Tap tempo e cambio preset scattano alla pressione.
- **Manopole:** dopo un cambio di preset il valore si muove solo quando la manopola fisica lo raggiunge,
  così non ci sono salti.
- **Pedale d'espressione:** agisce subito, ammorbidito.
- **Assegnare:** clic destro su un comando, "Assegna MIDI", muovi il controller. Ogni comando ha una sola
  assegnazione, e la mappa resta sul computer.
- **Solo nel core, non ancora nell'interfaccia:** pulsanti che alternano a ogni pressione, encoder senza fine
  corsa, corsa ridotta o invertita.

Nel browser il MIDI funziona con Chrome, Edge e Firefox, [non con Safari](https://caniuse.com/midi).

## 8. Risposta delle manopole

I valori, confermati da Andre, stanno in `FEEL`, all'inizio di `app/js/knob.js`.

| Gesto | Effetto |
|---|---|
| Trascinamento | 300 px per l'intera corsa, 1500 con Shift |
| Inizio | I primi 4 px non muovono nulla |
| Valore predefinito | La manopola si ferma per 8 px, tranne con Shift |
| Inerzia | Segue la mano con circa 60 ms di ritardo; il suono segue la manopola che vedi |
| Rotellina e frecce | 0,1 su 10, 0,02 con Shift. Pag su e Pag giù: 1 |
| Doppio clic | Valore predefinito |

Il MIDI passa diretto, senza inerzia. Con "riduci animazioni" attivo nel sistema l'inerzia sparisce.
