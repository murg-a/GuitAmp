// Motore audio: costruisce la catena Web Audio e ne espone i parametri.
//
// Ingresso -> selezione canale (Input 1/2) -> Noise gate -> Input gain
//   -> Pedaliera (4 distorsioni, ordine libero, AudioWorklet sovracampionato 4x)
//   -> preampli: interno (filtro + 2 WaveShaper 4x) oppure modello NAM (rete neurale, WASM)
//   -> Tone stack (Bass/Mid/Treble/Presence) -> Master
//   -> Cassa (ConvolverNode: IR generata o reale) -> Delay -> Riverbero
//   -> Limiter di sicurezza -> Uscita

import { dbToGain, makeDriveCurve, makeCabinetIR, makeReverbIR, normalizeEnergy } from './dsp.js';
import { NamEngine } from '../vendor/nam/index.js';
import { NAM_MODELS, CAB_IRS, fetchText, fetchArrayBuffer } from './library.js';
import { PEDAL_DEFAULTS, isPedalParam, pedalMessage } from './pedals.js';

export const CHANNELS = {
  clean: {
    label: 'Clean',
    preHpf: 60, preMid: 0,
    stage1: (drive) => ({ k: 0.2 + drive * 0.25, asym: 0.03 }),
    stage2: { k: 0.3, asym: 0 }, // quasi lineare: tanto headroom
    interLpf: 9000,
    levelDb: 0,
  },
  crunch: {
    label: 'Crunch',
    preHpf: 90, preMid: 3,
    stage1: (drive) => ({ k: 1.5 + drive * 2.5, asym: 0.3 }),
    stage2: { k: 2, asym: 0.2 },
    interLpf: 7000,
    levelDb: -10,
  },
  lead: {
    label: 'Lead',
    preHpf: 140, preMid: 6,
    stage1: (drive) => ({ k: 3 + drive * 12, asym: 0.4 }),
    stage2: { k: 3, asym: 0.25 },
    interLpf: 6000,
    levelDb: -13,
  },
};

export const LATENCY_HINTS = {
  min: 0, // il minimo che il sistema concede
  interactive: 'interactive',
  safe: 'balanced', // buffer più grande: niente crepitii, un po' più di ritardo
};

export const DEFAULT_PARAMS = {
  inputChannel: 'auto', // auto | in1 | in2
  bypass: false, // ascolta il segnale diretto, senza ampli né effetti
  gateOn: true,
  gateThreshold: -72, // dB
  inputGain: 0, // dB
  ampModel: 'nam', // nam | builtin (l'ampli interno resta solo come riserva)
  namModel: 'jcm', // id in NAM_MODELS oppure 'custom' (file .nam caricato)
  namQuality: 'full', // full | light (modelli A2: metà rete, meno CPU)
  channel: 'crunch',
  drive: 5, // 0-10 (con NAM: quanto spingi il modello, 5 = 0 dB)
  bass: 5, mid: 5, treble: 5, presence: 5, // 0-10, 5 = piatto
  master: 5, // 0-10
  cabOn: true,
  cabModel: 'ir:celestion', // ir:<id> (IR reale) | custom | 4x12 / 2x12 / 1x12 (sintetiche)
  micPosition: 3, // 0 = centro del cono (brillante) .. 10 = bordo (scuro)
  micDistance: 2, // 0 = attaccato alla tela .. 10 = circa 30 cm
  delayOn: false,
  delayTime: 350, // ms
  delayFeedback: 30, // %
  delayMix: 25, // %
  reverbOn: true,
  reverbDecay: 1.8, // s
  reverbMix: 15, // %
  ...PEDAL_DEFAULTS, // pedali: tsOn, tsDrive, … e pedalOrder
};

const toneDb = (v) => (v - 5) * 2.4; // 0..10 -> -12..+12 dB
// Gain con NAM: 0..10 -> -18..+18 dB di segnale verso il modello (5 = come esce dalla scheda).
const namDriveDb = (v) => (v - 5) * 3.6;
// Livello d'uscita dei modelli NAM: ogni modello viene "ascoltato" una volta, in
// background, con una DI di riferimento, e il suo volume portato a NAM_TARGET_RMS_DB
// (scelto per suonare forte quanto i canali interni). Così passare da un ampli
// all'altro non fa salti di volume, anche con file .nam scaricati da internet.
const NAM_TARGET_RMS_DB = -17;
const NAM_MAX_TRIM_DB = 24;
// Master: 0..10 (7 = -4 dB). Il soft clipper finale tiene comunque i picchi sotto 0 dBFS.
const masterGain = (v) => (v <= 0 ? 0 : dbToGain((v - 7) * 4 - 4));

export async function listDevices() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return {
    inputs: devices.filter((d) => d.kind === 'audioinput'),
    outputs: devices.filter((d) => d.kind === 'audiooutput'),
  };
}

export const canSelectOutput = () =>
  typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;

export class AmpEngine {
  constructor() {
    this.params = { ...DEFAULT_PARAMS };
    this.ctx = null;
    this.stream = null;
    this.n = null; // nodi
    this.customIR = null; // AudioBuffer caricato dall'utente
    this.customIRName = '';
    this.customNam = null; // testo del file .nam caricato dall'utente
    this.customNamName = '';
    this.namInfo = null; // cosa dice di sé il modello NAM caricato
    this.namTrimDb = 0;
    this.namStatus = ''; // '' | loading | ready | error
    this.namError = '';
    this._namLoaded = ''; // chiave del modello attualmente nel nodo
    this._namQueue = Promise.resolve();
    this._irCache = new Map();
    this._namTrims = new Map(); // chiave modello -> correzione di livello (dB)
    this._reverbTimer = null;
  }

  get running() {
    return !!this.ctx && this.ctx.state !== 'closed';
  }

  async start({ inputId, outputId, latency = 'interactive' } = {}) {
    await this.stop();

    // Niente elaborazioni "da videochiamata": rovinerebbero il segnale della chitarra
    // e aggiungerebbero latenza.
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: inputId ? { exact: inputId } : undefined,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
      },
      video: false,
    });

    // Il contesto audio lavora alla stessa frequenza della scheda: se le due frequenze
    // sono diverse il browser deve ricampionare l'ingresso, e su Mac questo produce crepitii.
    const track = this.stream.getAudioTracks()[0];
    const inputRate = track && track.getSettings().sampleRate;
    const options = { latencyHint: LATENCY_HINTS[latency] ?? 'interactive' };
    if (inputRate) options.sampleRate = inputRate;
    const sinkId = outputId && outputId !== 'default' && canSelectOutput() ? outputId : '';
    let ctx;
    try {
      // Uscita scelta già alla creazione: evita di cambiare dispositivo "al volo".
      ctx = new AudioContext(sinkId ? { ...options, sinkId } : options);
    } catch (err) {
      console.warn('Opzioni AudioContext non supportate, uso i valori predefiniti:', err);
      ctx = new AudioContext({ latencyHint: options.latencyHint });
      if (sinkId) await ctx.setSinkId(sinkId).catch((e) => console.warn(e));
    }
    this.ctx = ctx;

    await ctx.audioWorklet.addModule(new URL('../worklets/noise-gate.js', import.meta.url));
    await ctx.audioWorklet.addModule(new URL('../worklets/pedals.js', import.meta.url));
    // Motore NAM (WebAssembly in un AudioWorklet): caricato una volta per contesto audio.
    // Se non parte (browser troppo vecchio), l'ampli interno funziona comunque.
    let namNode = null;
    try {
      const namEngine = await NamEngine.attach(ctx, {
        assetBaseUrl: new URL('../vendor/nam/', import.meta.url).href,
      });
      namNode = await namEngine.createNode();
    } catch (err) {
      console.warn('Motore NAM non disponibile:', err);
      this.namError = err.message || String(err);
    }
    if (this.ctx !== ctx) return; // spento nel frattempo

    this._build(namNode);
    this._namLoaded = '';
    this.applyAll();
    await ctx.resume();
    this._autoTimer = setInterval(() => this._autoSelectChannel(), 200);
  }

  async stop() {
    clearTimeout(this._reverbTimer);
    clearInterval(this._autoTimer);
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    const ctx = this.ctx;
    const n = this.n;
    this.ctx = null;
    this.n = null;
    if (n && n.nam) n.nam.dispose().catch(() => {});
    if (ctx && ctx.state !== 'closed') await ctx.close();
  }

  _build(namNode) {
    const ctx = this.ctx;
    const gain = (v = 1) => new GainNode(ctx, { gain: v });
    const filter = (type, frequency, Q = 0.707, g = 0) =>
      new BiquadFilterNode(ctx, { type, frequency, Q, gain: g });

    const n = {};
    n.source = new MediaStreamAudioSourceNode(ctx, { mediaStream: this.stream });
    n.splitter = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 });
    n.sel1 = gain(1);
    n.sel2 = gain(0);
    n.mono = new GainNode(ctx, { channelCount: 1, channelCountMode: 'explicit' });
    n.source.connect(n.splitter);
    n.splitter.connect(n.sel1, 0);
    n.splitter.connect(n.sel2, 1);
    n.meter1 = new AnalyserNode(ctx, { fftSize: 1024 });
    n.meter2 = new AnalyserNode(ctx, { fftSize: 1024 });
    n.splitter.connect(n.meter1, 0);
    n.splitter.connect(n.meter2, 1);
    n.sel1.connect(n.mono);
    n.sel2.connect(n.mono);

    n.inMeter = new AnalyserNode(ctx, { fftSize: 1024 });
    n.mono.connect(n.inMeter);

    n.gate = new AudioWorkletNode(ctx, 'noise-gate', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
    });
    n.inputGain = gain(1);
    n.pedals = new AudioWorkletNode(ctx, 'pedalboard', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
      channelCount: 1, channelCountMode: 'explicit',
    });
    n.preHpf = filter('highpass', 80, 0.7);
    n.preMid = filter('peaking', 800, 0.9, 0);
    n.shaper1 = new WaveShaperNode(ctx, { oversample: '4x' });
    n.dc1 = filter('highpass', 25, 0.7);
    n.interLpf = filter('lowpass', 7000, 0.7);
    n.shaper2 = new WaveShaperNode(ctx, { oversample: '4x' });
    n.dc2 = filter('highpass', 25, 0.7);
    n.bass = filter('lowshelf', 120);
    n.mid = filter('peaking', 650, 0.8);
    n.treble = filter('highshelf', 2500);
    n.presence = filter('highshelf', 5000);
    n.level = gain(1);
    n.master = gain(1);
    // Preampli interno
    n.builtinOut = gain(1);
    chain(n.mono, n.gate, n.inputGain, n.pedals, n.preHpf, n.preMid, n.shaper1, n.dc1, n.interLpf,
      n.shaper2, n.dc2, n.level, n.builtinOut, n.bass);
    // Preampli NAM: collegato solo quando è in uso, così non consuma CPU.
    n.nam = namNode;
    n.namOut = gain(0);
    if (n.nam) chain(n.nam, n.namOut, n.bass);
    n.namConnected = false;
    chain(n.bass, n.mid, n.treble, n.presence, n.master);

    // Cassa: convolver oppure bypass
    // Normalizzazione fatta da noi (energia unitaria): livello prevedibile tra IR diverse.
    n.cab = new ConvolverNode(ctx, { disableNormalization: true });
    n.cabWet = gain(1);
    n.cabDry = gain(0);
    n.cabOut = gain(1);
    // Microfono: la IR è registrata in un punto preciso; questi filtri spostano il
    // microfono virtuale. Posizione: centro = più acuti, bordo = più scuro e corposo.
    // Distanza: vicino = effetto prossimità (più bassi), lontano = meno bassi e una
    // riflessione corta (pavimento/tela) che "apre" il suono.
    n.micHigh = filter('highshelf', 2500, 0.707, 0);
    n.micBody = filter('peaking', 1200, 0.8, 0);
    n.micLow = filter('lowshelf', 180, 0.707, 0);
    n.micDirect = gain(1);
    n.micRefl = new DelayNode(ctx, { maxDelayTime: 0.01, delayTime: 0.0005 });
    n.micReflGain = gain(0);
    chain(n.master, n.cab, n.micHigh, n.micBody, n.micLow);
    chain(n.micLow, n.micDirect, n.cabWet);
    chain(n.micLow, n.micRefl, n.micReflGain, n.cabWet);
    n.cabWet.connect(n.cabOut);
    chain(n.master, n.cabDry, n.cabOut);

    // Delay con feedback filtrato (suono "analogico", ripetizioni più scure)
    n.delay = new DelayNode(ctx, { maxDelayTime: 2 });
    n.delayTone = filter('lowpass', 3500, 0.7);
    n.delayFb = gain(0.3);
    n.delayWet = gain(0);
    n.delaySum = gain(1);
    n.cabOut.connect(n.delaySum);
    chain(n.cabOut, n.delay, n.delayTone, n.delayFb, n.delay);
    chain(n.delayTone, n.delayWet, n.delaySum);

    // Riverbero a convoluzione (IR generata)
    n.reverb = new ConvolverNode(ctx, { disableNormalization: true });
    n.reverbWet = gain(0);
    n.out = gain(1);
    n.delaySum.connect(n.out);
    chain(n.delaySum, n.reverb, n.reverbWet, n.out);

    // Bypass: segnale diretto dalla scheda, utile per confrontare.
    n.ampOut = gain(1);
    n.bypass = gain(0);
    n.out.connect(n.ampOut);
    n.mono.connect(n.bypass);

    // Protezione finale senza latenza (il DynamicsCompressor aggiunge ~6 ms di lookahead):
    // lineare fino a -3 dBFS, poi arrotonda dolcemente i picchi.
    n.safety = new WaveShaperNode(ctx, { curve: makeSafetyCurve(), oversample: '2x' });
    n.outMeter = new AnalyserNode(ctx, { fftSize: 1024 });
    n.ampOut.connect(n.safety);
    n.bypass.connect(n.safety);
    chain(n.safety, n.outMeter, ctx.destination);

    this.n = n;
  }

  /** Imposta un parametro (aggiorna la catena se è in funzione). */
  set(name, value) {
    this.params[name] = value;
    if (!this.n) return;
    const n = this.n;
    const t = this.ctx.currentTime;
    const smooth = (param, v) => param.setTargetAtTime(v, t, 0.015);

    switch (name) {
      case 'inputChannel': {
        const ch = value === 'auto' ? this.autoChannel || 'in1' : value;
        smooth(n.sel1.gain, ch === 'in2' ? 0 : 1);
        smooth(n.sel2.gain, ch === 'in2' ? 1 : 0);
        break;
      }
      case 'bypass':
        smooth(n.ampOut.gain, value ? 0 : 1);
        smooth(n.bypass.gain, value ? 1 : 0);
        break;
      case 'gateOn':
        n.gate.parameters.get('enabled').setValueAtTime(value ? 1 : 0, t);
        break;
      case 'gateThreshold':
        n.gate.parameters.get('threshold').setValueAtTime(value, t);
        break;
      case 'inputGain':
        smooth(n.inputGain.gain, dbToGain(value));
        break;
      case 'ampModel': case 'namModel': case 'namQuality':
        this._updateAmpModel();
        break;
      case 'channel': {
        const ch = CHANNELS[value] || CHANNELS.crunch;
        smooth(n.preHpf.frequency, ch.preHpf);
        smooth(n.preMid.gain, ch.preMid);
        smooth(n.interLpf.frequency, ch.interLpf);
        smooth(n.level.gain, dbToGain(ch.levelDb));
        n.shaper2.curve = makeDriveCurve(ch.stage2.k, ch.stage2.asym);
        this._updateDrive();
        break;
      }
      case 'drive':
        this._updateDrive();
        if (n.nam) n.nam.inputGain.setTargetAtTime(dbToGain(namDriveDb(value)), t, 0.015);
        break;
      case 'bass': case 'mid': case 'treble': case 'presence':
        smooth(n[name].gain, toneDb(value));
        break;
      case 'master':
        smooth(n.master.gain, masterGain(value));
        break;
      case 'cabOn':
        smooth(n.cabWet.gain, value ? 1 : 0);
        smooth(n.cabDry.gain, value ? 0 : 0.25); // senza cassa il suono è molto più forte e aspro
        break;
      case 'cabModel':
        this._updateCab();
        break;
      case 'micPosition':
        smooth(n.micHigh.gain, (3 - value) * 1.2); // +3.6 dB al centro, -8.4 dB al bordo
        smooth(n.micBody.gain, (value - 3) * 0.35);
        break;
      case 'micDistance': {
        smooth(n.micLow.gain, (2 - value) * 0.9); // prossimità: +1.8 dB attaccato, -7.2 dB lontano
        const refl = Math.max(0, value - 2) * 0.04;
        smooth(n.micReflGain.gain, refl);
        smooth(n.micDirect.gain, 1 / (1 + refl)); // stesso volume a ogni distanza
        n.micRefl.delayTime.setTargetAtTime(0.00025 + value * 0.00012, t, 0.05);
        break;
      }
      case 'delayOn': case 'delayMix':
        smooth(n.delayWet.gain, this.params.delayOn ? this.params.delayMix / 100 : 0);
        break;
      case 'delayTime':
        n.delay.delayTime.setTargetAtTime(value / 1000, t, 0.05);
        break;
      case 'delayFeedback':
        smooth(n.delayFb.gain, Math.min(value, 95) / 100);
        break;
      case 'reverbOn': case 'reverbMix':
        smooth(n.reverbWet.gain, this.params.reverbOn ? this.params.reverbMix / 100 : 0);
        break;
      case 'reverbDecay':
        clearTimeout(this._reverbTimer);
        this._reverbTimer = setTimeout(() => this._updateReverb(), 150);
        break;
      default:
        if (isPedalParam(name)) this._queuePedals();
        break;
    }
  }

  /** Manda al worklet lo stato della pedaliera (una volta sola anche se cambiano più parametri). */
  _queuePedals() {
    if (this._pedalsQueued) return;
    this._pedalsQueued = true;
    queueMicrotask(() => {
      this._pedalsQueued = false;
      if (this.n) this.n.pedals.port.postMessage(pedalMessage(this.params));
    });
  }

  applyAll() {
    for (const [k, v] of Object.entries(this.params)) this.set(k, v);
    this._updateReverb();
  }

  setParams(params) {
    Object.assign(this.params, params);
    if (this.n) this.applyAll();
  }

  async loadImpulseResponse(file) {
    this.customIR = await this._decodeIR(await file.arrayBuffer());
    this.customIRName = file.name;
    this.set('cabModel', 'custom');
  }

  /** Decodifica un'IR: primo canale, al massimo 1 secondo, normalizzata come le IR interne. */
  async _decodeIR(bytes) {
    const tmp = this.ctx || new OfflineAudioContext(1, 1, 48000);
    const decoded = await tmp.decodeAudioData(bytes);
    const len = Math.min(decoded.length, decoded.sampleRate);
    const data = normalizeEnergy(decoded.getChannelData(0).slice(0, len));
    const buf = new AudioBuffer({ numberOfChannels: 1, length: len, sampleRate: decoded.sampleRate });
    buf.copyToChannel(data, 0);
    return buf;
  }

  /** Carica un file .nam scelto dall'utente e lo usa come preampli. */
  async loadNamFile(file) {
    const text = await file.text();
    let json;
    try { json = JSON.parse(text); } catch { throw new Error('non è un file .nam valido'); }
    if (!json || !json.architecture || !json.weights) throw new Error('non è un file .nam valido');
    this.customNam = text;
    this.customNamName = file.name;
    this._namLoaded = '';
    this.params.ampModel = 'nam';
    this.params.namModel = 'custom';
    if (this.n) await this._updateAmpModel();
  }

  /** Passa dal preampli interno al modello NAM (e carica il modello scelto). */
  _updateAmpModel() {
    if (!this.n) return Promise.resolve();
    this._namQueue = this._namQueue.then(() => this._applyAmpModel()).catch((err) => {
      console.error(err);
    });
    return this._namQueue;
  }

  async _applyAmpModel() {
    const n = this.n;
    if (!n) return;
    const ctx = this.ctx;
    const smooth = (param, v) => param.setTargetAtTime(v, ctx.currentTime, 0.015);
    const useNam = this.params.ampModel === 'nam';

    if (!useNam) {
      smooth(n.namOut.gain, 0);
      smooth(n.builtinOut.gain, 1);
      if (n.namConnected) {
        setTimeout(() => {
          if (this.n === n && this.params.ampModel !== 'nam' && n.namConnected) {
            n.pedals.disconnect(n.nam);
            n.namConnected = false;
          }
        }, 100);
      }
      this._setNamStatus('');
      return;
    }

    if (!n.nam) {
      smooth(n.builtinOut.gain, 1);
      this.namError = this.namError || 'motore NAM non disponibile in questo browser';
      this._setNamStatus('error');
      return;
    }
    const id = this.params.namModel === 'custom' && !this.customNam ? 'jcm' : this.params.namModel;
    const slim = this.params.namQuality === 'light' ? 0.5 : -1;
    const key = id === 'custom' ? `custom:${this.customNamName}` : id;
    if (key !== this._namLoaded) {
      smooth(n.namOut.gain, 0);
      this._setNamStatus('loading');
      try {
        let json;
        if (id === 'custom') json = this.customNam;
        else {
          const model = NAM_MODELS.find((m) => m.id === id) || NAM_MODELS[0];
          json = await fetchText(new URL(`../../${model.file}`, import.meta.url));
        }
        if (this.n !== n) return;
        const [info, trim] = await Promise.all([
          n.nam.loadModel(json, { slimSize: slim }),
          this._namAutoLevel(key, json, slim),
        ]);
        this.namInfo = info;
        this.namTrimDb = trim;
        this._namLoaded = key;
      } catch (err) {
        this._namLoaded = '';
        this.namInfo = null;
        this.namError = err.message || String(err);
        this._setNamStatus('error');
        // Senza modello il nodo NAM lascerebbe passare il segnale pulito: torna all'interno.
        smooth(n.builtinOut.gain, 1);
        return;
      }
    } else if (this.namInfo && this.namInfo.slimmable) {
      await n.nam.setSlimSize(slim < 0 ? 1 : slim);
    }
    if (this.n !== n || this.params.ampModel !== 'nam') return;
    if (!n.namConnected) {
      n.pedals.connect(n.nam);
      n.namConnected = true;
    }
    smooth(n.builtinOut.gain, 0);
    smooth(n.namOut.gain, dbToGain(this.namTrimDb || 0));
    this._setNamStatus('ready');
  }

  /**
   * Fa passare la DI di riferimento nel modello (in un contesto offline, fuori dal
   * percorso audio dal vivo) e restituisce i dB che servono per portarlo al livello
   * standard. Il risultato viene ricordato per ogni modello.
   */
  async _namAutoLevel(key, json, slim) {
    const cacheKey = `${key}|${slim}|${this.ctx.sampleRate}`;
    if (this._namTrims.has(cacheKey)) return this._namTrims.get(cacheKey);
    try {
      const sr = this.ctx.sampleRate;
      const bytes = await fetchArrayBuffer(new URL('../../assets/di-reference.wav', import.meta.url));
      const di = await this.ctx.decodeAudioData(bytes);
      const off = new OfflineAudioContext(1, di.length, sr);
      const engine = await NamEngine.attach(off, {
        assetBaseUrl: new URL('../vendor/nam/', import.meta.url).href,
      });
      const node = await engine.createNode();
      await node.loadModel(json, { slimSize: slim });
      const src = new AudioBufferSourceNode(off, { buffer: di });
      src.connect(node).connect(off.destination);
      src.start();
      const out = (await off.startRendering()).getChannelData(0);
      // Salta il primo mezzo secondo (il modello si "assesta").
      let sum = 0;
      const from = Math.floor(sr / 2);
      for (let i = from; i < out.length; i++) sum += out[i] * out[i];
      const rmsDb = 10 * Math.log10(sum / Math.max(1, out.length - from) || 1e-12);
      const trim = Math.max(-NAM_MAX_TRIM_DB, Math.min(NAM_MAX_TRIM_DB, NAM_TARGET_RMS_DB - rmsDb));
      this._namTrims.set(cacheKey, trim);
      return trim;
    } catch (err) {
      console.warn('Livello automatico NAM non riuscito, uso 0 dB:', err);
      return 0;
    }
  }

  _setNamStatus(status) {
    this.namStatus = status;
    if (status !== 'error' && this.n && this.n.nam) this.namError = '';
    if (this.onNamStatus) this.onNamStatus(status);
  }

  _updateDrive() {
    const ch = CHANNELS[this.params.channel] || CHANNELS.crunch;
    const { k, asym } = ch.stage1(this.params.drive);
    this.n.shaper1.curve = makeDriveCurve(k, asym);
  }

  async _updateCab() {
    const model = this.params.cabModel;
    const n = this.n;
    if (model === 'custom' && this.customIR) {
      n.cab.buffer = this.customIR;
      return;
    }
    if (model.startsWith('ir:')) {
      const ir = CAB_IRS.find((c) => `ir:${c.id}` === model);
      if (ir) {
        try {
          let buf = this._irCache.get(ir.id);
          if (!buf || buf.sampleRate !== this.ctx.sampleRate) {
            buf = await this._decodeIR(await fetchArrayBuffer(new URL(`../../${ir.file}`, import.meta.url)));
            this._irCache.set(ir.id, buf);
          }
          if (this.n === n && this.params.cabModel === model) n.cab.buffer = buf;
          return;
        } catch (err) {
          console.error('IR non caricata:', err);
        }
      }
    }
    const sr = this.ctx.sampleRate;
    const data = makeCabinetIR(['4x12', '2x12', '1x12'].includes(model) ? model : '4x12', sr);
    const buf = new AudioBuffer({ numberOfChannels: 1, length: data.length, sampleRate: sr });
    buf.copyToChannel(data, 0);
    n.cab.buffer = buf;
  }

  _updateReverb() {
    if (!this.n) return;
    const sr = this.ctx.sampleRate;
    const [l, r] = makeReverbIR(sr, this.params.reverbDecay);
    const buf = new AudioBuffer({ numberOfChannels: 2, length: l.length, sampleRate: sr });
    buf.copyToChannel(l, 0);
    buf.copyToChannel(r, 1);
    this.n.reverb.buffer = buf;
  }

  /** Livelli di picco (dBFS) in ingresso e uscita, per i VU meter. */
  levels() {
    if (!this.n) return { input: -Infinity, output: -Infinity };
    return { input: peakDb(this.n.inMeter), output: peakDb(this.n.outMeter) };
  }

  /**
   * In modalità "auto" usa l'ingresso su cui arriva la chitarra. Serve per esempio
   * con la Scarlett Solo, dove la chitarra (INST) è sull'ingresso 2.
   */
  _autoSelectChannel() {
    if (!this.n || this.params.inputChannel !== 'auto') return;
    const a = peakDb(this.n.meter1);
    const b = peakDb(this.n.meter2);
    let pick = this.autoChannel || 'in1';
    if (a > -50 && a > b + 10) pick = 'in1';
    else if (b > -50 && b > a + 10) pick = 'in2';
    if (pick !== this.autoChannel) {
      this.autoChannel = pick;
      this.set('inputChannel', 'auto');
      if (this.onAutoChannel) this.onAutoChannel(pick);
    }
  }

  info() {
    if (!this.ctx) return null;
    const track = this.stream && this.stream.getAudioTracks()[0];
    const settings = track ? track.getSettings() : {};
    return {
      sampleRate: this.ctx.sampleRate,
      baseLatency: this.ctx.baseLatency || 0,
      outputLatency: this.ctx.outputLatency || 0,
      inputLatency: settings.latency || 0,
      inputChannels: settings.channelCount || 1,
    };
  }
}

function makeSafetyCurve(size = 2048) {
  const knee = dbToGain(-3);
  const curve = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const x = ((i * 2) / (size - 1) - 1) * 2; // copre fino a +6 dBFS
    const ax = Math.abs(x);
    const y = ax <= knee ? ax : knee + (1 - knee) * Math.tanh((ax - knee) / (1 - knee));
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

function chain(...nodes) {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
}

const meterBuf = new Float32Array(1024);
function peakDb(analyser) {
  analyser.getFloatTimeDomainData(meterBuf);
  let peak = 0;
  for (let i = 0; i < meterBuf.length; i++) {
    const v = Math.abs(meterBuf[i]);
    if (v > peak) peak = v;
  }
  return 20 * Math.log10(peak || 1e-9);
}
