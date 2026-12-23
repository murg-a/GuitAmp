// Dove gira l'interfaccia: in un browser o dentro l'app per Linux, Windows e macOS. Il resto di
// app/js usa solo quello che esce da qui, e non sa quale dei due sia.
//
// Host (host.js, native.js):
//   init, params, call, on, presetValues, setPresets, loadIr, snapshot, restore
//   power, powerOn, powerOff, devices, canPickOutput, usingBuiltIn, sampleRate, latency
//   midiConnected, midiAllowed, connectMidi, openFile, saveFile
//   avvisi: state, power, ir, midi, devices, lost, notice
// Archivio (storage.js, native.js): session, myPresets, irLibrary, sha256
const parts = window.__JUCE__ ? [await import('./native.js')] : await Promise.all([import('./host.js'), import('./storage.js')]);

export const { Host, session, myPresets, irLibrary, sha256 } = Object.assign({}, ...parts);
