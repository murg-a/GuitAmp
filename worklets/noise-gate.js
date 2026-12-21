// Noise gate con isteresi, hold e rilascio morbido.
// Gira nel thread audio (AudioWorklet), quindi non aggiunge latenza percettibile.
class NoiseGateProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'threshold', defaultValue: -60, minValue: -100, maxValue: 0, automationRate: 'k-rate' },
      { name: 'enabled', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    const coef = (seconds) => Math.exp(-1 / (seconds * sampleRate));
    this.envAttack = coef(0.0005);
    this.envRelease = coef(0.03);
    this.gainOpen = coef(0.001);
    this.gainClose = coef(0.06);
    this.holdSamples = Math.round(0.04 * sampleRate);
    this.env = 0;
    this.gain = 1;
    this.hold = 0;
    this.open = true;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || input.length === 0) return true;

    const enabled = parameters.enabled[0] >= 0.5;
    const openThr = Math.pow(10, parameters.threshold[0] / 20);
    const closeThr = openThr * 0.5; // isteresi di ~6 dB: evita il "chattering"
    const frames = input[0].length;

    for (let i = 0; i < frames; i++) {
      let peak = 0;
      for (let ch = 0; ch < input.length; ch++) {
        const v = Math.abs(input[ch][i]);
        if (v > peak) peak = v;
      }
      const c = peak > this.env ? this.envAttack : this.envRelease;
      this.env = c * this.env + (1 - c) * peak;

      if (!enabled || this.env > openThr) {
        this.open = true;
        this.hold = this.holdSamples;
      } else if (this.env < closeThr) {
        if (this.hold > 0) this.hold--;
        else this.open = false;
      }

      const target = this.open ? 1 : 0;
      const g = target > this.gain ? this.gainOpen : this.gainClose;
      this.gain = g * this.gain + (1 - g) * target;

      for (let ch = 0; ch < output.length; ch++) {
        const src = input[ch] || input[0];
        output[ch][i] = src[i] * this.gain;
      }
    }
    return true;
  }
}

registerProcessor('noise-gate', NoiseGateProcessor);
