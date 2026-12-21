# Crediti

I file di questa cartella vengono dalla libreria open source di TONE3000
(<https://github.com/tone-3000/nam-wasm>, cartella `library/`), licenza MIT
(testo completo in `LICENSE-tone3000`).

| File | Origine |
|---|---|
| `nam/deluxe-a2.nam` | Fender Deluxe Reverb (NAM A2) |
| `nam/ac10.nam` | Vox AC10 (NAM A2) |
| `nam/jc.nam` | Roland JC-120 (NAM A2) |
| `nam/dumble.nam` | Dumble Overdrive Special (NAM A2) |
| `nam/jcm.nam` | Marshall JCM800 (NAM A2) |
| `nam/ampeg.nam` | Ampeg V-2 (NAM A2) |
| `nam/5153.nam` | EVH 5153 con boost (NAM A2), di pippress |
| `ir/celestion.wav`, `ir/eminence.wav`, `ir/mesa.wav`, `ir/ampeg.wav` | IR di casse |
| `di-reference.wav` | 4 secondi di "Brit - Guitar.wav" (DI di chitarra), usati per pareggiare il volume dei modelli |

Il motore in `../vendor/nam/` è il pacchetto npm `neural-amp-modeler-wasm` 4.1.0
(TONE3000, MIT), basato su NeuralAmpModelerCore di Steven Atkinson (MIT).
