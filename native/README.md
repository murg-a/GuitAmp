# GuitAmp per Linux, Windows e macOS

Il [core](../core/README.md) nativo, con l'interfaccia di [`app/`](../app/) in una finestra. Scheda
audio, MIDI e file li gestisce il programma, quindi il ritardo non dipende da un browser.

La finestra e l'audio usano [JUCE](https://juce.com) (AGPLv3, compatibile con la GPLv3 di GuitAmp).

## Installare su Linux Mint 22

Scarica `guitamp-linux-deb` dall'ultima esecuzione riuscita di
[App](https://github.com/murg-a/guitamp/actions/workflows/app.yml) (serve un account GitHub), estrai
il file e aprilo con un doppio clic, oppure:

```sh
sudo apt install ./guitamp_*_amd64.deb
```

Poi: scheda audio collegata, tasto INST acceso, Direct Monitor spento, cuffie, **Accendi**.

## Installare su Windows e macOS

Dalla stessa pagina, `guitamp-windows` o `guitamp-macos`. I pacchetti non sono firmati, quindi al
primo avvio il sistema chiede una conferma.

- **Windows 10 e 11.** Apri `GuitAmp-*-Windows.exe`. Se compare "PC protetto da Windows": Ulteriori
  informazioni, Esegui comunque. Non serve essere amministratore. Per una latenza bassa installa il
  driver ASIO della scheda audio.
- **macOS 11 o successivo, Intel e chip Apple.** Apri `GuitAmp-*-macOS.dmg` e trascina GuitAmp in
  Applicazioni. Al primo avvio macOS lo blocca: vai in Impostazioni di Sistema, Privacy e sicurezza, e
  scegli Apri comunque. Poi consenti l'uso del microfono, che per macOS comprende la scheda audio.

## Compilare

Servono CMake 3.22 e un compilatore C++17. JUCE si scarica da solo. Su Ubuntu e Mint le librerie da
installare sono nel file [`app.yml`](../.github/workflows/app.yml); su Windows serve il pacchetto
NuGet di WebView2, come indicato lì.

```sh
cmake -S native -B native/build && cmake --build native/build --parallel
(cd native/build && cpack -G DEB)   # Linux; Windows: -G INNOSETUP, macOS: -G DragNDrop
```

## Com'è fatto

| File | Compito |
|---|---|
| `src/Main.cpp` | La finestra, che mostra `app/` con il motore web del sistema |
| `src/Bridge.cpp` | I messaggi con l'interfaccia, i preset e le IR salvati su disco |
| `src/AudioHost.cpp` | Scheda audio e MIDI |
| [`app/js/native.js`](../app/js/native.js) | L'altro capo dei messaggi |

L'interfaccia non sa dove gira: [`platform.js`](../app/js/platform.js) le dà la versione per il
browser o quella per l'app. Solo `Main.cpp` e `AudioHost.cpp` dipendono dalle schede e dalle finestre
di JUCE; `Bridge.cpp` usa i suoi tipi di base.

- **Linux.** Passa da PipeWire con la sua libreria JACK, senza togliere l'audio agli altri
  programmi. ALSA diretta si usa solo se PipeWire e JACK non ci sono.
- **Windows.** Prima ASIO, se c'è una scheda con il suo driver, poi Windows Audio a basso ritardo.
- **Impostazioni, preset e IR.** Linux: `~/.config/GuitAmp`. macOS:
  `~/Library/Application Support/GuitAmp`. Windows: `%APPDATA%\GuitAmp`.
- **Latenza.** Minima 64 campioni, Interattiva 128, Sicura 256.

## Misure

`guitamp-bench` (nel core) misura il lavoro del processore blocco per blocco. Su un core di un server
Xeon a 2,1 GHz, blocchi da 64 campioni a 48 kHz (1,33 ms), dicembre 2026:

| | Media | Blocco peggiore |
|---|---|---|
| Solo ampli, qualità completa | 2% | 3% |
| Solo ampli, qualità leggera | 1% | 1% |
| Cassa | 0,5% | 4% |
| Quattro distorsioni insieme | 9% | 11% |
| Tutto acceso, qualità completa | 13% | 23% |
| Tutto acceso, cambiando ampli | 14–19% | 24–48% |

Il margine è ampio, quindi il motore non è stato toccato. Sullo stesso server, con PipeWire e una
scheda simulata, dall'ingresso all'uscita passano 175 campioni (3,6 ms) a 128 campioni per blocco: a
questi si aggiunge il ritardo della scheda vera, ancora da misurare. Su Linux l'interfaccia è
disegnata senza scheda grafica, e mentre si suona è quella a usare più processore (circa un terzo di
un core).

## Da provare

- Windows su un PC vero, con una scheda audio. A ogni modifica una macchina di prova di GitHub installa
  l'app e controlla che l'interfaccia si veda, ma senza suono. Linux Mint e Mac sono già provati.
- Un controller MIDI vero, su tutti i sistemi.
- Il ritardo con una scheda vera, da misurare.
