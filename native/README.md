# GuitAmp for Linux, Windows and macOS

The native [core](../core/README.md), with the interface from [`app/`](../app/) in a window. The program
itself handles the audio interface, MIDI and files, so the latency does not depend on a browser.

The window and the audio use [JUCE](https://juce.com) (AGPLv3, compatible with GuitAmp's GPLv3).

## Install on Linux Mint 22

Download `guitamp-linux-deb` from the latest successful run of
[App](https://github.com/murg-a/guitamp/actions/workflows/app.yml) (you need a GitHub account), extract the
file and open it with a double click, or run:

```sh
sudo apt install ./guitamp_*_amd64.deb
```

Then: connect the audio interface, turn INST on and Direct Monitor off, put on your headphones and press
**Turn on**. The interface starts in English; to change it, **Options → Language**.

## Install on Windows and macOS

From the same page, `guitamp-windows` or `guitamp-macos`. The packages are not signed, so the system asks
for confirmation the first time.

- **Windows 10 and 11.** Open `GuitAmp-*-Windows.exe`. If "Windows protected your PC" appears: More info,
  Run anyway. You do not need to be an administrator. For low latency, install the ASIO driver of your
  audio interface.
- **macOS 11 or later, Intel and Apple chips.** Open `GuitAmp-*-macOS.dmg` and drag GuitAmp to
  Applications. macOS blocks it the first time: go to System Settings, Privacy & Security, and choose Open
  Anyway. Then allow the microphone, which for macOS includes the audio interface.

## Build

You need CMake 3.22 and a C++17 compiler. JUCE is downloaded automatically. The libraries to install on
Ubuntu and Mint are listed in [`app.yml`](../.github/workflows/app.yml); Windows needs the WebView2 NuGet
package, as shown there.

```sh
cmake -S native -B native/build && cmake --build native/build --parallel
(cd native/build && cpack -G DEB)   # Linux; Windows: -G INNOSETUP, macOS: -G DragNDrop
```

## How it works

| File | Role |
|---|---|
| `src/Main.cpp` | The window, which shows `app/` with the system's web engine |
| `src/Bridge.cpp` | The messages to and from the interface, and the presets and IRs saved to disk |
| `src/AudioHost.cpp` | Audio interface and MIDI |
| [`app/js/native.js`](../app/js/native.js) | The other end of the messages |

The interface does not know where it runs: [`platform.js`](../app/js/platform.js) gives it the browser
version or the app version. Only `Main.cpp` and `AudioHost.cpp` depend on JUCE's devices and windows;
`Bridge.cpp` uses its basic types.

- **Linux.** It goes through PipeWire with its JACK library, without taking the audio away from other
  programs. ALSA is used directly only if PipeWire and JACK are missing.
- **Windows.** ASIO first, if there is an audio interface with its own driver, then low-latency Windows Audio.
- **Settings, presets and IRs.** Linux: `~/.config/GuitAmp`. macOS:
  `~/Library/Application Support/GuitAmp`. Windows: `%APPDATA%\GuitAmp`.
- **Latency.** Lowest 64 samples, Balanced 128, Safe 256.

## Measurements

On one core of a 2.1 GHz Xeon server, blocks of 64 samples at 48 kHz (`guitamp-bench`, December 2026):

| | Average | Worst block |
|---|---|---|
| Amp only, full quality | 2% | 3% |
| Everything on, full quality | 13% | 23% |
| Everything on, switching amps | 14–19% | 24–48% |

With PipeWire and a simulated audio interface, input to output takes 3.6 ms at 128 samples per block, plus
the latency of the real interface. On Linux the interface is drawn without a graphics card and uses about a
third of a core while you play.

What is left to test is in [PROGETTO.md](../docs/PROGETTO.md#a-che-punto-siamo) (in Italian).
