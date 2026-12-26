# TALE

<img src="docs/logo.svg" alt="TALE: Tone, Amp & Loudspeaker Emulator" width="560">

A free and open source guitar amp simulator. Plug in your guitar, choose a preset and play.

- **In the browser:** <https://murg-a.github.io/GuitAmp/>, with Google Chrome or Edge. Nothing to install.
- **Apps for Linux, macOS and Windows:** test versions, [how to install them](native/README.md). They have
  less latency than the browser.

The interface is in English and Italian: **Options → Language**.

## Getting started

1. Connect your guitar to the audio interface and press its **INST** button. Set the gain: even when you
   play hard, the light must never turn red.
2. Turn off **Direct Monitor** on the audio interface, or you will also hear the guitar without the amp.
3. Put on your headphones, press **Turn on** and allow the microphone: to the computer, an audio interface
   is a microphone.

No guitar at hand: **Options → Input → Recorded guitar**.

## How to use it

```
Input | Pitch | Drives | Amp =link= Cab | EQ | Effects | Output
```

Click a box in the chain to open its screen, double-click an item to turn it on or off.

- **Knobs:** drag up and down, with **Shift** for fine adjustment. Double-click for the default value. The
  mouse wheel and the arrow keys work after you click the knob.
- **Link:** changing the amp also changes the cab and the mics.
- **Cab:** drag the mics in front of the cone, or load your own IR as a `.wav` file.
- **Gate:** at the top, one for the whole chain. All the way to the left is off.
- **Presets:** click the name for the list. Yours stay on your computer and are exported as `.tale` files.
- **MIDI:** **Options → MIDI → Connect**. There is a [ready-made map](docs/TECNICO.md#7-midi) (in Italian);
  to change it, right-click a control and choose **Assign MIDI**.

## Troubleshooting

| Problem | Solution |
|---|---|
| I hear nothing | Look at the bar next to **Input**. If it does not move, open **Options** and change **Channel** or **Input** |
| I hear the clean guitar under the sound | Turn off Direct Monitor on the audio interface |
| Crackles | **Options → Latency → Safe**, or **Amp quality → Light**. Close other programs that use audio |
| Delay | **Latency → Lowest**, and set the audio interface to 48 kHz. The browser always has more than the app |
| Squeals or hum | Turn up **Gate**, turn down **Gain**, move away from the monitors |
| Red bar on Input | Turn down the gain on the audio interface |
| Red bar on Output | Turn down **Output** or **Master** |
| The browser does not see the audio interface | Allow the microphone for the site. On a Mac also in *System Settings → Privacy & Security → Microphone* |
| I cannot choose the output in Safari or Firefox | They use the system output. In Safari, MIDI does not work either |

## For developers

```
app/        interface, the same in the browser and in the apps
core/       audio engine in C++, also compiled for the browser
native/     apps for Linux, macOS and Windows
presets/    factory presets
assets/     amp models, cab IRs, test guitar
docs/       project and technical document
```

To run it locally: double-click `avvia.command` (Mac), or run `python3 -m http.server 8000` and open
<http://localhost:8000>. Opening `index.html` directly is not enough. The site updates itself at every
merge into `main`.

The code comments and these documents are in Italian:

- [Project](docs/PROGETTO.md): goal, decisions, what is missing
- [Technical document](docs/TECNICO.md): sounds, parameters, presets, MIDI
- [Engine](core/README.md) · [Credits and origin of the audio files](assets/CREDITS.md)

## License

TALE is distributed under the [GNU GPL version 3](LICENSE). The third-party components in
`core/third_party/`, `app/fonts/` and `assets/` keep their own licenses, stated in their folders.
