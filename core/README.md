# Il core di GuitAmp

Il motore audio in C++: riceve campioni e parametri, restituisce campioni e livelli. Non sa nulla di
interfacce, file o schede audio, quindi lo stesso codice gira nel browser (WebAssembly) e nelle app
per Windows, macOS e Linux. Parametri, preset e MIDI sono descritti nel
[documento tecnico](../docs/TECNICO.md).

## Compilare e provare

Servono CMake 3.20 e un compilatore C++17. Nessun'altra dipendenza.

```sh
cmake -S core -B build && cmake --build build --parallel
ctest --test-dir build                       # tutti i test
build/guitamp-bench .                        # quanto lavora il processore
build/guitamp-render . ingresso.wav uscita.wav presets/07-eclipse-stretto.guitamp drop.on=1 drop.semitones=2
```

Per il browser, con [Emscripten](https://emscripten.org) installato:

```sh
core/build-web.sh                            # aggiorna core/web/guitamp-core.wasm
node core/tests/web.mjs build/guitamp-render # confronta con il nativo
```

`core/web/guitamp-core.wasm` sta nel repository, così il sito funziona senza compilare nulla. **Chi
cambia il codice C++ lo ricompila nella stessa pull request**, con Emscripten 7.0.5: GitHub lo
ricompila e segnala se il file è rimasto indietro.

## Com'è fatto

| Parte | File | Compito |
|---|---|---|
| Parametri | `include/guitamp/Params.h` | Elenco unico: identificativo, intervallo, valore iniziale, unità |
| Motore | `include/guitamp/Engine.h` | La catena audio |
| Comandi | `include/guitamp/Controller.h` | Preset, link ampli–cassa, MIDI: ogni interfaccia passa da qui |
| Interfaccia C | `include/guitamp/capi.h` | Per WebAssembly e per altri linguaggi |
| Browser | `web/` | Il core in un AudioWorklet |
| Blocchi | `src/dsp/` | Pedali, ampli, cassa, effetti |

- `Engine::process` non alloca memoria, non aspetta e non legge file.
- `Engine::setParameter` si può chiamare da qualsiasi thread. `Controller` va usato da un thread
  alla volta, mai da quello audio (nel browser il thread è uno solo, e va bene così).
- Il motore lavora a blocchi interni di 32 campioni: il suono non dipende dalla scheda audio.

## Aggiungere un parametro

1. `ParamId` in `Params.h` e la riga corrispondente in `Params.cpp`, nello stesso ordine.
2. L'uso in `Engine.cpp`, dentro `configure()`.
3. La riga nella sezione 4 del documento tecnico.

Preset e MIDI lo vedono da soli. Un identificativo pubblicato non cambia più.

## Cambiare un ampli o una cassa

Il file si indica in `assets/library.json`, letto da browser, app, test e strumenti. Per un ampli si
aggiornano poi la correzione di volume in `NamAmp.cpp` (`guitamp-render . --measure`) e i riferimenti
`amp-*.f32`; in ogni caso `assets/CREDITS.md`.

## Riferimenti dei test

`tests/golden/` contiene l'uscita di due motori di riferimento sullo stesso tratto di chitarra:

- `amp-*.f32`: NeuralAmpModelerCore. Si rifanno con `nam_reference.cpp`.
- `drive-*.f32`: le distorsioni del primo prototipo web, che non è più nel repository. Il codice e il
  programma che li ha generati (`core/tests/golden/drives.mjs`) restano nel ramo
  [`versione-stabile-core`](https://github.com/murg-a/guitamp/tree/versione-stabile-core).
