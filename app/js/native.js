// Le app per Linux, Windows e macOS: il core, la scheda audio, il MIDI e i file li gestisce il
// programma (native/src/Bridge.cpp), e qui ci sono solo i messaggi per parlargli. Ha la stessa
// forma di host.js e storage.js; l'elenco è in platform.js.
import { BUILT_IN, DEMO, best } from './devices.js';
import { t } from './i18n.js';

// ---------- Messaggi ----------
const { backend } = window.__JUCE__;
const waiting = new Map();
let lastId = 0;
let listener = () => {};
backend.addEventListener('guitamp', (m) => {
  if (m.event) { listener(m.event, m.detail); return; }
  const w = waiting.get(m.id);
  waiting.delete(m.id);
  if (m.error === undefined) w?.resolve(m.result);
  else w?.reject(new Error(m.error));
});
const native = (call, ...args) => new Promise((resolve, reject) => {
  waiting.set(++lastId, { resolve, reject });
  backend.emitEvent('guitamp', { id: lastId, call, args });
});

const base64 = (buffer) => {
  const bytes = new Uint8Array(buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};
const get = async (path) => (await fetch(new URL(`../../${path}`, import.meta.url))).text();

// Il menu del browser (Indietro, Ricarica…) in un programma non ha senso. Nei campi di testo resta.
document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input')) e.preventDefault(); });

// ---------- Archivio: file nella cartella dell'utente ----------
const doc = async (name, fallback) => {
  let value = fallback;
  try { value = JSON.parse(await native('readDoc', name)) ?? fallback; } catch { /* non c'è ancora */ }
  return { load: () => value, save: (v) => { value = v; return native('writeDoc', name, JSON.stringify(v)); } };
};
export const session = await doc('session', {});
export const myPresets = await doc('presets', []);
const irList = await doc('irs', []); // { sha, name }: il suono sta in un file a parte
export const irLibrary = {
  list: async () => irList.load(),
  async put({ sha, name, bytes }) {
    await native('putIr', sha, base64(bytes));
    await irList.save([...irList.load().filter((i) => i.sha !== sha), { sha, name }]);
  },
  async remove(sha) {
    await irList.save(irList.load().filter((i) => i.sha !== sha));
    await native('removeIr', sha);
  },
};
export const sha256 = (buffer) => native('sha256', base64(buffer));

// ---------- Scheda audio ----------
const BUFFER = { min: 64, interactive: 128, safe: 256 };
// Dalla strada migliore alla peggiore. Su Linux "JACK" è PipeWire; ASIO e "Low Latency" sono Windows.
const TYPES = ['JACK', 'ASIO', 'CoreAudio', 'Windows Audio (Low Latency Mode)', 'Windows Audio', 'ALSA', 'Windows Audio (Exclusive Mode)', 'DirectSound'];
const rank = (type) => (TYPES.indexOf(type) + TYPES.length + 1) % (TYPES.length + 1);
const split = (id) => { const [type, ...name] = id.split('|'); return { type, name: name.join('|') }; };

export class Host extends EventTarget {
  constructor() {
    super();
    this.power = 'off'; // off | starting | on
    this.ir = null; // IR dell'utente nel motore: { sha, name }
    this.list = [];
    this.midiConnected = false;
    this.canPickOutput = true;
    this.sampleRate = 0;
    listener = (event, detail) => this._event(event, detail);
  }

  _emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  on(type, fn) { this.addEventListener(type, (e) => fn(e.detail)); }
  _event(event, detail) {
    if (event === 'state') {
      detail.values = Float32Array.from(detail.values);
      this.lastState = detail;
    }
    if (event === 'lost') this._setPower('off');
    this._emit(event, detail);
  }
  _setPower(power) {
    this.power = power;
    this._emit('power', power);
  }

  async init() {
    this.params = await native('params');
    const names = JSON.parse(await get('presets/index.json'));
    return Promise.all(names.map((n) => get(`presets/${n}`)));
  }

  async presetValues(text) {
    const values = Float32Array.from(await native('presetValues', text));
    const i = this.params.findIndex((p) => p.id === 'cab.model');
    if (JSON.parse(text).params?.['cab.model'] === 'user') values[i] = this.params[i].max;
    return values;
  }

  // ---------- Comandi ----------
  call(name, ...args) { return native(name, ...args); }
  async setPresets(list) {
    this.list = list;
    await native('setPresetList', list);
  }
  async loadIr(ir, select = true) {
    if (ir.bytes) await native('loadUserIr', ir.name, base64(ir.bytes), select);
    else await native('loadStoredIr', ir.sha, ir.name, select);
    this.ir = ir;
    this._emit('ir');
  }
  async snapshot() {
    const [sound, settings] = await Promise.all([native('savePreset', ''), native('saveSettings')]);
    return { sound, settings };
  }
  // Il preset scelto prima delle modifiche, come in host.js. La IR è già nel motore.
  async restore({ sound, settings, preset, light, tuner }) {
    await native('setPresetList', this.list);
    if (preset >= 0) await native('selectPreset', preset);
    if (sound) await native('loadPreset', sound);
    if (settings) await native('loadSettings', settings);
    await Promise.all([native('set', 'system.light', light ? 1 : 0), native('set', 'tuner.on', tuner ? 1 : 0)]);
  }

  // ---------- Audio ----------
  async devices() {
    this.types = (await native('devices')).sort((a, b) => rank(a.type) - rank(b.type));
    const list = (key) => this.types.flatMap(({ type, [key]: names }) => names.map((name) => ({
      deviceId: `${type}|${name}`, name, type, label: this.types.length > 1 ? (type === 'JACK' ? t('{name} (PipeWire or JACK)', { name }) : `${name} (${type})`) : name,
    })));
    return { inputs: list('inputs'), outputs: list('outputs') };
  }

  /** Ingresso e uscita devono stare nello stesso sistema audio, e con ASIO nella stessa scheda. */
  async _choose(input, output) {
    const { inputs, outputs } = await this.devices();
    const known = (list, id) => list.find((d) => d.deviceId === id);
    // Senza una scheda audio si parte dal primo sistema che ha sia ingressi sia uscite.
    const usable = this.types.filter((t) => t.inputs.length && t.outputs.length).map((t) => t.type);
    const from = input === DEMO ? null
      : known(inputs, input) ?? best(inputs.filter((d) => usable.includes(d.type))) ?? inputs.find((d) => usable.includes(d.type));
    if (input !== DEMO && !from) throw new Error(t('no audio input found. Connect your audio interface and try again'));
    const type = from?.type ?? known(outputs, output)?.type ?? this.types.find((t) => t.outputs.length)?.type;
    const near = outputs.filter((d) => d.type === type);
    const to = (this.types.find((t) => t.type === type)?.separate ? near.find((d) => d.deviceId === output) : null)
      ?? near.find((d) => d.name === from?.name) ?? best(near) ?? near[0];
    if (!to) throw new Error(t('no audio output found. Connect your audio interface or headphones and try again'));
    return { input: from?.deviceId ?? DEMO, output: to.deviceId };
  }

  async powerOn({ input = '', output = '', latency, channel }) {
    if (this.power === 'starting') return null;
    this._setPower('starting');
    try {
      const used = await this._choose(input, output);
      await native('setInput', channel);
      const { type, name } = split(used.output);
      const opened = await native('open', {
        type, output: name, input: used.input === DEMO ? '' : split(used.input).name, demo: used.input === DEMO, buffer: BUFFER[latency] ?? 128,
      });
      Object.assign(this, { sampleRate: opened.sampleRate, deviceLatency: opened.latency, input: used.input });
      this._setPower('on');
      return used;
    } catch (err) {
      await native('close');
      this._setPower('off');
      throw err;
    }
  }
  async powerOff() {
    await native('close');
    this._setPower('off');
  }
  get usingBuiltIn() { return BUILT_IN.test(this.input ?? ''); }
  /** Ritardo stimato dalla corda alla cuffia, in millisecondi. */
  latency() { return this.deviceLatency + 1000 * (this.lastState?.latency ?? 0) / this.sampleRate; }

  // ---------- MIDI ----------
  async midiAllowed() { return true; }
  async connectMidi() {
    const names = await native('connectMidi');
    this.midiConnected = true;
    this._emit('midi', names);
  }

  // ---------- File ----------
  saveFile(name, text) { return native('saveFile', name, text, t('Save preset')); }
  openFile(accept) {
    return new Promise((resolve) => {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept });
      input.onchange = () => resolve(input.files[0] ?? null);
      input.oncancel = () => resolve(null);
      input.click();
    });
  }
}
