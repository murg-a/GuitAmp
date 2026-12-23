// Il core in WebAssembly suona come quello nativo?
// Uso: node core/tests/web.mjs <percorso di guitamp-render>
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GuitAmpCore, libraryFiles } from '../web/guitamp-core.js';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const render = process.argv[2];
const di = readFileSync(join(repo, 'assets/di-reference.wav'));
const x = Float32Array.from({ length: (di.length - 44) >> 1 }, (_, i) => di.readInt16LE(44 + 2 * i) / 32768);
const tmp = mkdtempSync(join(tmpdir(), 'guitamp-'));
let failed = 0;
const check = (ok, what) => { if (!ok) { failed++; console.log('FALLITO:', what); } };

const start = () => {
  const core = new GuitAmpCore(readFileSync(join(repo, 'core/web/guitamp-core.wasm')), 48000);
  const { amps, cabs } = libraryFiles(JSON.parse(readFileSync(join(repo, 'assets/library.json'))), core.params);
  amps.forEach((f, i) => core.loadAmp(i, readFileSync(join(repo, f))));
  cabs.forEach((f, i) => core.loadCab(i, readFileSync(join(repo, f))));
  return core;
};
const play = (core) => {
  const l = new Float32Array(x.length);
  const r = new Float32Array(x.length);
  const t0 = performance.now();
  for (let i = 0; i < x.length; i += 128) core.process(x.subarray(i, i + 128), l.subarray(i, i + 128), r.subarray(i, i + 128));
  return { l, r, load: (performance.now() - t0) / (x.length / 48) * 100 };
};

/** Lo stesso suono dai due motori, con un preset e i parametri dati. */
const compare = (name, preset, params = {}) => {
  const path = join(repo, 'presets', preset);
  const core = start();
  core.loadPreset(readFileSync(path, 'utf8'));
  for (const [id, value] of Object.entries(params)) core.set(id, value);
  const { l, r, load } = play(core);
  const out = join(tmp, 'out.wav');
  execFileSync(render, [repo, join(repo, 'assets/di-reference.wav'), out, path, ...Object.entries(params).map((p) => p.join('='))]);
  const bytes = readFileSync(out);
  const native = new Float32Array(bytes.buffer.slice(bytes.byteOffset + 44, bytes.byteOffset + bytes.length));
  let e = 0;
  let s = 0;
  for (let i = 0; i < x.length; i++) {
    e += (l[i] - native[2 * i]) ** 2 + (r[i] - native[2 * i + 1]) ** 2;
    s += native[2 * i] ** 2 + native[2 * i + 1] ** 2;
  }
  const db = 10 * Math.log10(e / s);
  console.log(`${name.padEnd(32)} differenza ${db.toFixed(0).padStart(5)} dB   carico ${load.toFixed(0)}%`);
  check(db < -80, `${name} suona diverso`);
};

for (const file of readdirSync(join(repo, 'presets')).filter((f) => f.endsWith('.guitamp')).sort()) compare(file, file);
// Quello che nessun preset di fabbrica usa.
const DEFAULT = '00-default.guitamp';
compare('Pitch Bend', DEFAULT, { 'bend.on': 1, 'bend.position': 70, 'bend.mix': 60 });
compare('Drop Tune', DEFAULT, { 'drop.on': 1, 'drop.semitones': 5 });
compare('EQ', DEFAULT, { 'eq.on': 1, 'eq.80': 6, 'eq.640': -8, 'eq.5000': 5 });
compare('Chorus', DEFAULT, { 'chorus.on': 1, 'chorus.depth': 80, 'chorus.mix': 60 });
compare('Due microfoni', DEFAULT, { 'cab.dyn.on': 1, 'cab.cond.on': 1, 'cab.blend': 50 });
compare('Qualità leggera', DEFAULT, { 'system.light': 1 });
compare('Ampli e cassa esclusi', DEFAULT, { 'amp.on': 0, 'cab.on': 0 });

const core = start();
check(JSON.parse(core.savePreset('Perché no? 🎸')).name === 'Perché no? 🎸', 'nome con accenti');
core.set('amp.model', 'eclipse');
check(core.get('cab.model') === 2, 'link tra ampli e cassa');
core.midi([0xB0, 104, 127], 0);
check(core.get('green.on') === 1, 'MIDI');
let error = '';
try { core.loadPreset('{'); } catch (err) { error = err.message; }
check(error.length > 0, 'preset rotto segnalato');
console.log(failed ? `${failed} controlli falliti` : 'tutto a posto');
process.exit(failed ? 1 : 0);
