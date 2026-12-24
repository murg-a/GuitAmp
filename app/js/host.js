// Chi ospita il core nel browser: scheda audio, MIDI e file. L'interfaccia ci arriva da
// platform.js; nelle app native il posto di questa classe lo prende NativeHost (native.js).
//
// Da spento risponde una copia del core nella pagina; da acceso quella nel thread audio.
// Lo stato passa dall'una all'altra, quindi l'interfaccia non vede differenza.
import { GuitAmpCore, libraryFiles } from '../../core/web/guitamp-core.js';
import { BUILT_IN, DEMO, best } from './devices.js';
import { t } from './i18n.js';

const url = (path) => new URL(`../../${path}`, import.meta.url);
async function get(path, kind = 'arrayBuffer') {
  const r = await fetch(url(path));
  if (!r.ok) throw new Error(t('cannot download {path} (error {status})', { path, status: r.status }));
  return r[kind]();
}

const LATENCY = { min: 0, interactive: 'interactive', safe: 'balanced' };

export class Host extends EventTarget {
  constructor() {
    super();
    this.power = 'off'; // off | starting | on
    this.ir = null; // IR dell'utente nel motore: { sha, name, bytes }
    this.list = [];
    this.midiAccess = null;
    navigator.mediaDevices?.addEventListener?.('devicechange', () => this._emit('devices'));
    document.addEventListener('visibilitychange', () => this.wakeLock());
  }

  _emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  on(type, fn) { this.addEventListener(type, (e) => fn(e.detail)); }

  /** Carica il motore e i preset di fabbrica. Non chiede permessi e non apre la scheda. */
  async init() {
    const [wasm, names] = await Promise.all([get('core/web/guitamp-core.wasm'), get('presets/index.json', 'json')]);
    this.wasm = wasm;
    const module = await WebAssembly.compile(wasm);
    this.local = new GuitAmpCore(module, 48000);
    this.scratch = new GuitAmpCore(module, 48000);
    this.params = this.local.params;
    return Promise.all(names.map((n) => get(`presets/${n}`, 'text')));
  }

  /** I valori che un preset imposta, per sapere se il suono è stato modificato. */
  async presetValues(text) {
    this.scratch.loadPreset(text);
    const values = this.scratch.values();
    const i = this.scratch.index.get('cab.model');
    if (JSON.parse(text).params?.['cab.model'] === 'user') values[i] = this.params[i].max;
    return values;
  }

  // ---------- Comandi ----------
  async call(name, ...args) {
    if (this.node) return this._post(name, args);
    const result = this.local[name](...args);
    this._emit('state', { ...this.local.state(), channel: 0 });
    return result;
  }

  _post(name, args) {
    return new Promise((resolve, reject) => {
      this.waiting.set(++this.lastId, { resolve, reject });
      this.node.port.postMessage({ id: this.lastId, call: name, args });
    });
  }

  async setPresets(list) {
    this.list = list;
    await this.call('setPresetList', list);
  }

  async loadIr(ir, select = true) {
    await this.call('loadUserIr', ir.name, ir.bytes, select);
    this.ir = ir;
    this._emit('ir');
  }

  /** Tutto lo stato del motore, per salvarlo o trasferirlo. */
  async snapshot() {
    const [sound, settings] = await Promise.all([this.call('savePreset', ''), this.call('saveSettings')]);
    return { sound, settings };
  }

  // Ordine importante: la IR prima del preset che la usa, il preset scelto prima delle modifiche.
  _restore(call, { sound, settings, preset, light, tuner }) {
    const done = [];
    if (this.ir) done.push(call('loadUserIr', this.ir.name, this.ir.bytes, false));
    done.push(call('setPresetList', this.list));
    if (preset >= 0) done.push(call('selectPreset', preset));
    if (sound) done.push(call('loadPreset', sound));
    if (settings) done.push(call('loadSettings', settings)); // dopo i preset, che azzerano le casse modificate
    done.push(call('set', 'system.light', light ? 1 : 0), call('set', 'tuner.on', tuner ? 1 : 0));
    return done;
  }

  /** Rimette uno stato salvato da snapshot(). */
  async restore(state) {
    this._restore((name, ...args) => this.local[name](...args), state);
    this._emit('state', { ...this.local.state(), channel: 0 });
  }

  // ---------- Audio ----------
  async devices() {
    const all = await navigator.mediaDevices?.enumerateDevices?.() ?? [];
    const pick = (kind) => all.filter((d) => d.kind === kind && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
    return { inputs: pick('audioinput'), outputs: pick('audiooutput') };
  }
  get canPickOutput() { return 'setSinkId' in AudioContext.prototype; }
  get sampleRate() { return this.ctx?.sampleRate ?? 0; }

  /** Accende. options: { input, output, latency, channel }; restituisce i dispositivi scelti. */
  async powerOn(options) {
    if (this.power === 'starting') return null;
    if (this.power === 'on') await this.powerOff();
    this._setPower('starting');
    try {
      const used = await this._start(options);
      this._setPower('on');
      return used;
    } catch (err) {
      await this.powerOff();
      if (err.name === 'NotAllowedError') throw new Error(t('the browser cannot use the audio input. Allow the microphone for this site and try again'));
      if (err.name === 'NotFoundError') throw new Error(t('no audio input found. Connect your audio interface and try again'));
      throw err;
    }
  }

  async _start({ input = '', output = '', latency, channel }) {
    let source;
    let rate;
    if (input !== DEMO) {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error(t('this browser cannot open the audio input. Use Chrome from an https address or localhost'));
      ({ input, output } = await this._choose(input, output));
      const track = this.stream.getAudioTracks()[0];
      rate = track.getSettings().sampleRate;
      track.onended = () => this._lost(t('The audio interface was disconnected.'));
    }
    // Stessa frequenza della scheda: altrimenti il browser ricampiona, e su Mac crepita.
    const base = { latencyHint: LATENCY[latency] ?? 'interactive' };
    const sink = output && this.canPickOutput ? { sinkId: output } : {};
    try {
      this.ctx = new AudioContext({ ...base, ...(rate ? { sampleRate: rate } : {}), ...sink });
    } catch {
      this.ctx = new AudioContext(base);
      if (sink.sinkId) await this.ctx.setSinkId(sink.sinkId).catch((err) => console.warn(err));
    }
    const { ctx } = this;
    if (input === DEMO) {
      source = new AudioBufferSourceNode(ctx, { buffer: await ctx.decodeAudioData(await get('assets/di-reference.wav')), loop: true });
      source.start();
    } else source = new MediaStreamAudioSourceNode(ctx, { mediaStream: this.stream });

    await ctx.audioWorklet.addModule(url('core/web/guitamp-worklet.js'));
    const node = new AudioWorkletNode(ctx, 'guitamp', { outputChannelCount: [2], processorOptions: { wasm: this.wasm } });
    this.waiting = new Map();
    this.lastId = 0;
    await new Promise((resolve, reject) => {
      node.onprocessorerror = () => {
        reject(new Error(t('the audio engine does not start in this browser')));
        if (this.node === node) this._lost(t('The audio engine has stopped.'));
      };
      node.port.onmessage = ({ data }) => {
        if (data.ready) resolve();
        else if (data.state) { if (this.node === node) this._state(data.state); } else this._answer(data);
      };
    });

    this.files ??= (async () => {
      const { amps, cabs } = libraryFiles(await get('assets/library.json', 'json'), this.params);
      return Promise.all([Promise.all(amps.map((f) => get(f))), Promise.all(cabs.map((f) => get(f)))]);
    })();
    const [amps, cabs] = await this.files.catch((err) => { this.files = null; throw err; });

    // Da qui in poi i comandi vanno al thread audio: nessuno si perde nel passaggio.
    const { local } = this;
    const s = local.state();
    const at = (id) => s.values[local.index.get(id)];
    const state = {
      sound: local.savePreset(''), settings: local.saveSettings(), preset: s.preset,
      light: at('system.light'), tuner: at('tuner.on'),
    };
    this.node = node;
    const post = (name, ...args) => this._post(name, args);
    const done = [
      ...amps.map((a, i) => post('loadAmp', i, a)), ...cabs.map((c, i) => post('loadCab', i, c)),
      ...this._restore(post, state), post('setInput', channel),
    ];
    await ctx.resume();
    await Promise.all(done);
    source.connect(node).connect(ctx.destination);
    this.wakeLock();
    return { input, output };
  }

  /** Apre l'ingresso. Se nessuno ha ancora scelto, preferisce una scheda audio al microfono. */
  async _choose(input, output) {
    const open = async (id) => {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: {
        deviceId: id ? { exact: id } : undefined,
        echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 },
      } });
    };
    try { await open(input); } catch (err) {
      if (!input || !['OverconstrainedError', 'NotFoundError'].includes(err.name)) throw err;
      input = ''; // la scheda scelta l'ultima volta non c'è
      await open('');
    }
    // I nomi si leggono solo dopo il permesso.
    const { inputs, outputs } = await this.devices();
    if (!input && best(inputs)) {
      input = best(inputs).deviceId;
      this.stopStream();
      await open(input);
    }
    if (!outputs.some((d) => d.deviceId === output)) output = '';
    return { input, output: output || (best(outputs)?.deviceId ?? '') };
  }

  get usingBuiltIn() { return BUILT_IN.test(this.stream?.getAudioTracks()[0]?.label ?? ''); }

  _state(state) {
    this.lastState = state;
    this._emit('state', state);
  }

  _answer({ id, result, error }) {
    const w = this.waiting.get(id);
    this.waiting.delete(id);
    if (error === undefined) w?.resolve(result);
    else w?.reject(new Error(error));
  }

  async _lost(why) {
    if (this.power !== 'on') return;
    await this.powerOff();
    this._emit('lost', why);
  }

  stopStream() {
    for (const t of this.stream?.getTracks() ?? []) { t.onended = null; t.stop(); }
    this.stream = null;
  }

  async powerOff() {
    if (this.node) {
      // Se il thread audio non risponde più, si tiene lo stato di quando è stato acceso.
      const late = new Promise((r) => { setTimeout(r, 500); });
      const snap = await Promise.race([this.snapshot().catch(() => null), late]);
      const s = this.lastState;
      this.node = null;
      for (const w of this.waiting.values()) w.reject(new Error(t('audio turned off')));
      this.waiting.clear();
      if (snap && s) {
        const at = (id) => s.values[this.local.index.get(id)];
        this.restore({ ...snap, preset: s.preset, light: at('system.light'), tuner: at('tuner.on') });
      }
    }
    this.lastState = null;
    this.stopStream();
    const { ctx } = this;
    this.ctx = null;
    if (ctx && ctx.state !== 'closed') await ctx.close();
    this.lock?.release().catch(() => {});
    this.lock = null;
    this._setPower('off');
  }

  _setPower(power) {
    this.power = power;
    this._emit('power', power);
  }

  /** Mentre si suona lo schermo non si spegne. */
  async wakeLock() {
    if (!this.ctx || document.visibilityState !== 'visible') return;
    this.lock = await navigator.wakeLock?.request('screen').catch(() => null);
  }

  /** Ritardo stimato dalla corda alla cuffia, in millisecondi. */
  latency() {
    if (!this.ctx) return null;
    const input = this.stream?.getAudioTracks()[0].getSettings().latency ?? 0;
    const engine = (this.lastState?.latency ?? 0) / this.ctx.sampleRate;
    return 1000 * (input + this.ctx.baseLatency + (this.ctx.outputLatency || 0) + engine);
  }

  // ---------- MIDI ----------
  get hasMidi() { return 'requestMIDIAccess' in navigator; }
  get midiConnected() { return this.midiAccess !== null; }
  /** Vero se il permesso c'è già, e quindi ci si può collegare senza domande. */
  async midiAllowed() {
    return this.hasMidi && (await navigator.permissions?.query({ name: 'midi' }).catch(() => null))?.state === 'granted';
  }
  async connectMidi() {
    if (!this.hasMidi) throw new Error(t('this browser does not support MIDI. Try Chrome, Edge or Firefox'));
    try { this.midiAccess ??= await navigator.requestMIDIAccess(); } catch { throw new Error(t('the browser did not allow MIDI')); }
    const connect = () => {
      const inputs = [...this.midiAccess.inputs.values()].filter((i) => i.state === 'connected');
      for (const i of inputs) i.onmidimessage = (e) => this.call('midi', [...e.data], e.timeStamp).catch(() => {});
      this._emit('midi', inputs.map((i) => i.name));
    };
    this.midiAccess.onstatechange = connect;
    connect();
  }

  // ---------- File ----------
  saveFile(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  openFile(accept) {
    return new Promise((resolve) => {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept });
      input.onchange = () => resolve(input.files[0] ?? null);
      input.oncancel = () => resolve(null);
      input.click();
    });
  }
}
