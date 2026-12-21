// Motore audio: costruisce la catena Web Audio e ne espone i parametri.
//
// Ingresso -> selezione canale (Input 1/2) -> Noise gate -> Input gain
//   -> filtro pre-distorsione -> Stadio 1 (WaveShaper 4x) -> Stadio 2 (WaveShaper 4x)
//   -> Tone stack (Bass/Mid/Treble/Presence) -> Master
//   -> Cassa (ConvolverNode) -> Delay -> Riverbero -> Limiter di sicurezza -> Uscita

import { dbToGain, makeDriveCurve, makeCabinetIR, makeReverbIR, normalizeEnergy } from './dsp.js';

export const CHANNELS = {
  clean: {
    label: 'Clean',
    preHpf: 60, preMid: 0,
    stage1: (drive) => ({ k: 0.6 + drive * 0.35, bias: 0.05 }),
    stage2: { k: 0.8, bias: 0 },
    interLpf: 9000,
    levelDb: 0,
  },
  crunch: {
    label: 'Crunch',
    preHpf: 90, preMid: 3,
    stage1: (drive) => ({ k: 1.5 + drive * 2.5, bias: 0.15 }),
    stage2: { k: 2.5, bias: 0.1 },
    interLpf: 7000,
    levelDb: -3,
  },
  lead: {
    label: 'Lead',
    preHpf: 140, preMid: 6,
    stage1: (drive) => ({ k: 4 + drive * 14, bias: 0.2 }),
    stage2: { k: 4, bias: 0.15 },
    interLpf: 6000,
    levelDb: 0,
  },
};

export const DEFAULT_PARAMS = {
  inputChannel: 'in1', // in1 | in2 | mix
  gateOn: true,
  gateThreshold: -60, // dB
  inputGain: 0, // dB
  channel: 'crunch',
  drive: 5, // 0-10
  bass: 5, mid: 5, treble: 5, presence: 5, // 0-10, 5 = piatto
  master: 5, // 0-10
  cabOn: true,
  cabModel: '4x12', // 4x12 | 2x12 | 1x12 | custom
  delayOn: false,
  delayTime: 350, // ms
  delayFeedback: 30, // %
  delayMix: 25, // %
  reverbOn: true,
  reverbDecay: 1.8, // s
  reverbMix: 15, // %
};

const toneDb = (v) => (v - 5) * 2.4; // 0..10 -> -12..+12 dB
// Master: 0..10, con 10 dB di margine così i preset non colpiscono il limiter.
const masterGain = (v) => (v <= 0 ? 0 : dbToGain((v - 7) * 4 - 10));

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
    this._reverbTimer = null;
  }

  get running() {
    return !!this.ctx && this.ctx.state !== 'closed';
  }

  async start({ inputId, outputId, latency = 'interactive' } = {}) {
    await this.stop();
    const ctx = new AudioContext({ latencyHint: latency === 'min' ? 0 : 'interactive' });
    this.ctx = ctx;

    if (outputId && canSelectOutput()) {
      try {
        await ctx.setSinkId(outputId === 'default' ? '' : outputId);
      } catch (err) {
        console.warn('Impossibile selezionare l\'uscita audio:', err);
      }
    }

    await ctx.audioWorklet.addModule(new URL('../worklets/noise-gate.js', import.meta.url));

    // Niente elaborazioni "da videochiamata": rovinerebbero il segnale della chitarra
    // e aggiungerebbero latenza.
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: inputId ? { exact: inputId } : undefined,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
        latency: { ideal: 0 },
      },
      video: false,
    });

    this._build();
    this.applyAll();
    if (this.customIR && this.params.cabModel === 'custom') this.n.cab.buffer = this.customIR;
    await ctx.resume();
  }

  async stop() {
    clearTimeout(this._reverbTimer);
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.ctx && this.ctx.state !== 'closed') await this.ctx.close();
    this.ctx = null;
    this.n = null;
  }

  _build() {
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
    n.sel1.connect(n.mono);
    n.sel2.connect(n.mono);

    n.inMeter = new AnalyserNode(ctx, { fftSize: 1024 });
    n.mono.connect(n.inMeter);

    n.gate = new AudioWorkletNode(ctx, 'noise-gate', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
    });
    n.inputGain = gain(1);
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
    chain(n.mono, n.gate, n.inputGain, n.preHpf, n.preMid, n.shaper1, n.dc1, n.interLpf,
      n.shaper2, n.dc2, n.bass, n.mid, n.treble, n.presence, n.level, n.master);

    // Cassa: convolver oppure bypass
    // Normalizzazione fatta da noi (energia unitaria): livello prevedibile tra IR diverse.
    n.cab = new ConvolverNode(ctx, { disableNormalization: true });
    n.cabWet = gain(1);
    n.cabDry = gain(0);
    n.cabOut = gain(1);
    chain(n.master, n.cab, n.cabWet, n.cabOut);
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

    // Limiter di sicurezza per proteggere orecchie e cuffie
    n.limiter = new DynamicsCompressorNode(ctx, {
      threshold: -3, knee: 0, ratio: 20, attack: 0.001, release: 0.1,
    });
    n.outMeter = new AnalyserNode(ctx, { fftSize: 1024 });
    chain(n.out, n.limiter, n.outMeter, ctx.destination);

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
        const [a, b] = { in1: [1, 0], in2: [0, 1], mix: [0.5, 0.5] }[value] || [1, 0];
        smooth(n.sel1.gain, a);
        smooth(n.sel2.gain, b);
        break;
      }
      case 'gateOn':
        n.gate.parameters.get('enabled').setValueAtTime(value ? 1 : 0, t);
        break;
      case 'gateThreshold':
        n.gate.parameters.get('threshold').setValueAtTime(value, t);
        break;
      case 'inputGain':
        smooth(n.inputGain.gain, dbToGain(value));
        break;
      case 'channel': {
        const ch = CHANNELS[value] || CHANNELS.crunch;
        smooth(n.preHpf.frequency, ch.preHpf);
        smooth(n.preMid.gain, ch.preMid);
        smooth(n.interLpf.frequency, ch.interLpf);
        smooth(n.level.gain, dbToGain(ch.levelDb));
        n.shaper2.curve = makeDriveCurve(ch.stage2.k, ch.stage2.bias);
        this._updateDrive();
        break;
      }
      case 'drive':
        this._updateDrive();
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
        smooth(n.reverbWet.gain, this.params.reverbOn ? (this.params.reverbMix / 100) * 1.5 : 0);
        break;
      case 'reverbDecay':
        clearTimeout(this._reverbTimer);
        this._reverbTimer = setTimeout(() => this._updateReverb(), 150);
        break;
      default:
        break;
    }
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
    const tmp = this.ctx || new OfflineAudioContext(1, 1, 48000);
    const decoded = await tmp.decodeAudioData(await file.arrayBuffer());
    // Usa solo il primo canale, al massimo 1 secondo, normalizzato come le IR interne.
    const len = Math.min(decoded.length, decoded.sampleRate);
    const data = normalizeEnergy(decoded.getChannelData(0).slice(0, len));
    const buf = new AudioBuffer({ numberOfChannels: 1, length: len, sampleRate: decoded.sampleRate });
    buf.copyToChannel(data, 0);
    this.customIR = buf;
    this.customIRName = file.name;
    this.set('cabModel', 'custom');
  }

  _updateDrive() {
    const ch = CHANNELS[this.params.channel] || CHANNELS.crunch;
    const { k, bias } = ch.stage1(this.params.drive);
    this.n.shaper1.curve = makeDriveCurve(k, bias);
  }

  _updateCab() {
    const model = this.params.cabModel;
    if (model === 'custom' && this.customIR) {
      this.n.cab.buffer = this.customIR;
      return;
    }
    const sr = this.ctx.sampleRate;
    const data = makeCabinetIR(model === 'custom' ? '4x12' : model, sr);
    const buf = new AudioBuffer({ numberOfChannels: 1, length: data.length, sampleRate: sr });
    buf.copyToChannel(data, 0);
    this.n.cab.buffer = buf;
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
