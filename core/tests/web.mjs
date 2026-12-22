// Il core in WebAssembly suona come quello nativo?
// Uso: node core/tests/web.mjs <percorso di guitamp-render>
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GuitAmpCore } from '../web/guitamp-core.js';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const render = process.argv[2];
const di = readFileSync(join(repo, 'assets/di-reference.wav'));
const x = Float32Array.from({ length: (di.length - 44) >> 1 }, (_, i) => di.readInt16LE(44 + 2 * i) / 32768);
const tmp = mkdtempSync(join(tmpdir(), 'guitamp-'));
let failed = 0;
const check = (ok, what) => { if (!ok) { failed++; console.log('FALLITO:', what); } };

const start = () => {
  const core = new GuitAmpCore(readFileSync(join(repo, 'core/web/guitamp-core.wasm')), 48000);
  ['deluxe-a2', 'jcm', '5153'].forEach((n, i) => core.loadAmp(i, readFileSync(join(repo, `assets/nam/${n}.nam`))));
  ['eminence', 'celestion', 'mesa'].forEach((n, i) => core.loadCab(i, readFileSync(join(repo, `assets/ir/${n}.wav`))));
  return core;
};
const play = (core) => {
  const l = new Float32Array(x.length);
  const r = new Float32Array(x.length);
  const t0 = performance.now();
  for (let i = 0; i < x.length; i += 128) core.process(x.subarray(i, i + 128), l.subarray(i, i + 128), r.subarray(i, i + 128));
  return { l, r, load: (performance.now() - t0) / (x.length / 48) * 100 };
};

for (const file of readdirSync(join(repo, 'presets')).filter((f) => f.endsWith('.guitamp')).sort()) {
  const path = join(repo, 'presets', file);
  const core = start();
  core.loadPreset(readFileSync(path, 'utf8'));
  const { l, r, load } = play(core);
  const out = join(tmp, 'out.wav');
  execFileSync(render, [repo, join(repo, 'assets/di-reference.wav'), out, path]);
  const bytes = readFileSync(out);
  const native = new Float32Array(bytes.buffer.slice(bytes.byteOffset + 44, bytes.byteOffset + bytes.length));
  let e = 0;
  let s = 0;
  for (let i = 0; i < x.length; i++) {
    e += (l[i] - native[2 * i]) ** 2 + (r[i] - native[2 * i + 1]) ** 2;
    s += native[2 * i] ** 2 + native[2 * i + 1] ** 2;
  }
  const db = 10 * Math.log10(e / s);
  console.log(`${file.padEnd(32)} differenza ${db.toFixed(0).padStart(5)} dB   carico ${load.toFixed(0)}%`);
  check(db < -80, `${file} suona diverso`);
}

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
