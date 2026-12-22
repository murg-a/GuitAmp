// Il core dentro un AudioWorklet. La pagina gli manda { id, call, args }, dove call è un
// metodo di GuitAmpCore, e riceve { id, result } oppure { id, error }. Una trentina di volte al
// secondo arriva anche { state }: valori dei parametri, livelli, preset in uso.
import { GuitAmpCore } from './guitamp-core.js';

const CALLS = new Set(['loadAmp', 'loadCab', 'loadUserIr', 'set', 'recommendedCab', 'loadPreset', 'savePreset',
  'setPresetList', 'selectPreset', 'midi', 'learn', 'saveSettings', 'loadSettings', 'setInput']);

class GuitAmpProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.core = new GuitAmpCore(processorOptions.wasm, sampleRate);
    this.silence = new Float32Array(128);
    this.every = Math.round(sampleRate / 30 / 128);
    this.count = 0;
    this.input = 'auto'; // auto | 0 | 1
    this.channel = 0;
    this.peaks = [0, 0];
    this.port.onmessage = ({ data }) => this._call(data);
    this.port.postMessage({ ready: true, params: this.core.params });
  }

  _call({ id, call, args = [] }) {
    try {
      if (!CALLS.has(call)) throw new Error(`comando sconosciuto: ${call}`);
      const result = call === 'setInput' ? this._setInput(args[0]) : this.core[call](...args);
      this.port.postMessage({ id, result });
    } catch (err) {
      this.port.postMessage({ id, error: err.message || String(err) });
    }
  }

  _setInput(input) {
    this.input = input;
    if (input !== 'auto') this.channel = input;
  }

  /** In automatico usa l'ingresso su cui arriva la chitarra (con la Scarlett Solo è il 2). */
  _pick(channels) {
    if (this.input === 'auto' && channels.length > 1) {
      for (let c = 0; c < 2; c++) {
        let p = this.peaks[c] * 0.995;
        for (const v of channels[c]) p = Math.max(p, Math.abs(v));
        this.peaks[c] = p;
      }
      const other = 1 - this.channel;
      if (this.peaks[other] > 0.003 && this.peaks[other] > 3 * this.peaks[this.channel]) this.channel = other;
    }
    return channels[this.channel] ?? channels[0] ?? this.silence;
  }

  process(inputs, outputs) {
    const [left, right = left] = outputs[0];
    this.core.process(this._pick(inputs[0]), left, right);
    if (++this.count >= this.every) {
      this.count = 0;
      this.port.postMessage({
        state: {
          values: this.core.values(), ...this.core.meters(), channel: this.channel,
          preset: this.core.presetIndex(), learning: this.core.learning(),
        },
      });
    }
    return true;
  }
}

registerProcessor('guitamp', GuitAmpProcessor);
