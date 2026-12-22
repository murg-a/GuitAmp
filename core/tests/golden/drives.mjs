// Genera i riferimenti delle distorsioni facendo girare il codice del prototipo
// (prototipo/worklets/pedals.js) fuori dal browser. Uso: node core/tests/golden/drives.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const at = (p) => new URL(p, import.meta.url);
const wav = readFileSync(at('../../../assets/di-reference.wav'));
const FROM = 48000; // da 1 s, mezzo secondo
const FRAMES = 24000;
const di = new Float32Array(FRAMES);
for (let i = 0; i < FRAMES; i++) di[i] = wav.readInt16LE(44 + 2 * (FROM + i)) / 32768;

globalThis.sampleRate = 48000;
globalThis.AudioWorkletProcessor = class { port = {}; };
let Pedalboard;
globalThis.registerProcessor = (_, c) => { Pedalboard = c; };
// Nel prototipo la classe Cream usa per il Tone una proprietà, "mix", che la pedaliera
// sovrascrive con la dissolvenza: la manopola Tone non ha effetto. Qui si corregge, perché il
// riferimento sia il pedale com'era pensato.
const source = readFileSync(at('../../../prototipo/worklets/pedals.js'), 'utf8').replace(
  /class Cream \{[\s\S]*?\n\}/, (c) => c.replaceAll('this.mix', 'this.toneMix'));
new Function(source)();

const CASES = {
  green: { ts: { on: true, drive: 7, tone: 6, level: 6 } },
  blue: { bb: { on: true, gain: 6, tone: 4, volume: 5 } },
  chainsaw: { hm: { on: true, low: 10, high: 8, dist: 8, tame: 0, level: 5 } },
  tight: { hm: { on: true, low: 8, high: 3, dist: 6, tame: 6, level: 4 } },
  wizard: { bm: { on: true, sustain: 8, tone: 4, volume: 5 } },
};
for (const [name, message] of Object.entries(CASES)) {
  const p = new Pedalboard();
  p.port.onmessage({ data: message });
  const run = (x) => {
    const y = new Float32Array(128);
    p.process([[x]], [[y]]);
    return y;
  };
  for (let i = 0; i < 100; i++) run(new Float32Array(128)); // le manopole arrivano a posto
  const out = new Float32Array(FRAMES);
  for (let i = 0; i + 128 <= FRAMES; i += 128) out.set(run(di.subarray(i, i + 128)), i);
  writeFileSync(at(`./drive-${name}.f32`), out.subarray(0, 12032));
}
