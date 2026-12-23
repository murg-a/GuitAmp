// Ponte tra JavaScript e il core in WebAssembly. Funziona nel thread audio del browser, dove
// mancano TextEncoder e TextDecoder, e in Node (per i test).

const encode = (text) => {
  const s = unescape(encodeURIComponent(text));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const decode = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return decodeURIComponent(escape(s));
};

export const BLOCK = 1024; // campioni elaborati al massimo in una chiamata

/** I file di ampli e casse nell'ordine del motore. list: assets/library.json; params: GuitAmpCore.params. */
export function libraryFiles(list, params) {
  const files = (kind, id) => params.find((p) => p.id === id).choices.filter((c) => c !== 'user').map((c) => {
    if (!list[kind][c]) throw new Error(`missing from library.json: ${c}`);
    return `assets/${list[kind][c]}`;
  });
  return { amps: files('amps', 'amp.model'), cabs: files('cabs', 'cab.model') };
}

export class GuitAmpCore {
  /** wasm: contenuto di guitamp-core.wasm (ArrayBuffer) oppure un WebAssembly.Module. */
  constructor(wasm, sampleRate) {
    const module = wasm instanceof WebAssembly.Module ? wasm : new WebAssembly.Module(wasm);
    this.x = new WebAssembly.Instance(module, { env: { emscripten_notify_memory_growth() {} } }).exports;
    this.x._initialize();
    this.h = this.x.ga_create(sampleRate);
    this.audio = this.x.malloc(4 * BLOCK * 3);
    this.params = JSON.parse(this._text(this.x.ga_params(this.h)));
    this.index = new Map(this.params.map((p, i) => [p.id, i]));
    this.scratch = this.x.malloc(4 * Math.max(6, this.params.length));
  }

  // La memoria può crescere, e allora le viste vanno rifatte.
  _floats(ptr, n) {
    if (!this.f32 || this.f32.buffer !== this.x.memory.buffer) this.f32 = new Float32Array(this.x.memory.buffer);
    return this.f32.subarray(ptr >> 2, (ptr >> 2) + n);
  }

  _text(ptr) {
    const m = new Uint8Array(this.x.memory.buffer);
    let end = ptr;
    while (m[end]) end++;
    return decode(m.slice(ptr, end));
  }

  /** Copia dei dati nella memoria del core, li passa a fn e li libera. */
  _with(datas, fn) {
    const ptrs = datas.map((d) => {
      const bytes = typeof d === 'string' ? encode(d) : new Uint8Array(d);
      const p = this.x.malloc(bytes.length + 1);
      const m = new Uint8Array(this.x.memory.buffer);
      m.set(bytes, p);
      m[p + bytes.length] = 0;
      return [p, bytes.length];
    });
    try { return fn(...ptrs); } finally { for (const [p] of ptrs) this.x.free(p); }
  }

  _check(ptr) {
    const error = this._text(ptr);
    if (error) throw new Error(error);
  }

  // ---------- File ----------
  loadAmp(amp, nam) { this._with([nam], ([p, n]) => this._check(this.x.ga_load_amp(this.h, amp, p, n))); }
  loadCab(cab, wav) { this._with([wav], ([p, n]) => this._check(this.x.ga_load_cab(this.h, cab, p, n))); }
  loadUserIr(name, wav, select = true) {
    this._with([name, wav], ([a], [p, n]) => this._check(this.x.ga_load_user_ir(this.h, a, p, n, select ? 1 : 0)));
  }

  // ---------- Parametri ----------
  set(id, value) {
    const i = this.index.get(id);
    if (i === undefined) throw new Error(`unknown parameter: ${id}`);
    const { choices } = this.params[i];
    this.x.ga_set(this.h, i, typeof value === 'string' && choices ? choices.indexOf(value) : Number(value));
  }
  get(id) { return this.x.ga_get(this.h, this.index.get(id)); }
  /** Tutti i valori, nell'ordine di this.params. */
  values() {
    this.x.ga_get_all(this.h, this.scratch);
    return this._floats(this.scratch, this.params.length).slice();
  }

  // ---------- Preset ----------
  loadPreset(json) {
    this._with([json], ([p]) => this._check(this.x.ga_preset_load(this.h, p)));
    return this.missingIr();
  }
  savePreset(name, author = '') {
    return this._with([name, author], ([a], [b]) => this._text(this.x.ga_preset_save(this.h, a, b)));
  }
  setPresetList(list) {
    this.x.ga_list_clear(this.h);
    for (const json of list) this._with([json], ([p]) => this._check(this.x.ga_list_add(this.h, p)));
  }
  selectPreset(i) { return this.x.ga_list_select(this.h, i) === 1; }
  presetIndex() { return this.x.ga_list_index(this.h); }
  /** SHA-256 della IR che il preset in uso aspetta, o ''. */
  missingIr() { return this._text(this.x.ga_missing_ir(this.h)); }

  // ---------- MIDI e impostazioni ----------
  midi(bytes, timeMs) { this.x.ga_midi(this.h, bytes[0], bytes[1] ?? 0, bytes[2] ?? 0, timeMs); }
  learn(target) { return this._with([target], ([p]) => this.x.ga_learn(this.h, p) === 1); }
  learning() { return this._text(this.x.ga_learning(this.h)); }
  saveSettings() { return this._text(this.x.ga_settings_save(this.h)); }
  loadSettings(json) { return this._with([json], ([p]) => this.x.ga_settings_load(this.h, p) === 1); }

  // ---------- Audio ----------
  /** Al massimo BLOCK campioni per volta. */
  process(input, left, right) {
    const n = left.length;
    const a = this.audio;
    this._floats(a, n).set(input);
    this.x.ga_process(this.h, a, a + 4 * BLOCK, a + 8 * BLOCK, n);
    left.set(this._floats(a + 4 * BLOCK, n));
    right.set(this._floats(a + 8 * BLOCK, n));
  }
  meters() {
    this.x.ga_meters(this.h, this.scratch);
    const [input, left, right, gate, tunerHz, latency] = this._floats(this.scratch, 6);
    return { input, left, right, gateOpen: gate > 0, tunerHz, latency };
  }

  /** Quello che serve a un'interfaccia per disegnarsi. */
  state() {
    return {
      values: this.values(), ...this.meters(),
      preset: this.presetIndex(), learning: this.learning(), missingIr: this.missingIr(),
    };
  }
}
