// Funzioni DSP "pure" (nessuna dipendenza dal browser): curve di saturazione,
// filtri biquad e generazione delle risposte all'impulso (IR) di cassa e riverbero.

export const dbToGain = (db) => Math.pow(10, db / 20);

/**
 * Curva di saturazione per WaveShaperNode: y = tanh(k·x + asym) − tanh(asym).
 * k = guadagno dello stadio, asym = asimmetria (armoniche pari, "valvolare").
 * L'asimmetria è applicata DOPO il guadagno: così la pendenza attorno a zero resta
 * k·sech²(asym) anche con gain alto, e i segnali deboli (code delle note) passano.
 * (Con l'offset applicato all'ingresso, k·bias saturava già a riposo: suono
 * sputacchiante, crepitii e volume bassissimo sui canali distorti.)
 * Il risultato è normalizzato in [-1, 1] e vale 0 per x = 0.
 */
export function makeDriveCurve(k, asym = 0, size = 8192) {
  const curve = new Float32Array(size);
  const offset = Math.tanh(asym);
  let max = 0;
  for (let i = 0; i < size; i++) {
    const x = (i * 2) / (size - 1) - 1;
    const y = Math.tanh(k * x + asym) - offset;
    curve[i] = y;
    if (Math.abs(y) > max) max = Math.abs(y);
  }
  if (max > 0) for (let i = 0; i < size; i++) curve[i] /= max;
  return curve;
}

/** Guadagno per piccoli segnali della curva (pendenza attorno a zero), dopo la normalizzazione. */
export function curveSmallSignalGain(curve) {
  const mid = (curve.length - 1) / 2;
  const i0 = Math.floor(mid) - 2;
  const i1 = Math.ceil(mid) + 2;
  return (curve[i1] - curve[i0]) / (((i1 - i0) * 2) / (curve.length - 1));
}

// --- Biquad (RBJ Audio EQ Cookbook) usato per costruire le IR offline ---

function biquadCoefs(type, f0, sr, q = 0.707, gainDb = 0) {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * f0) / sr;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  switch (type) {
    case 'lowpass':
      b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2;
      a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
      break;
    case 'highpass':
      b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2;
      a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
      break;
    case 'peaking':
      b0 = 1 + alpha * A; b1 = -2 * cos; b2 = 1 - alpha * A;
      a0 = 1 + alpha / A; a1 = -2 * cos; a2 = 1 - alpha / A;
      break;
    default:
      throw new Error(`Tipo di filtro non supportato: ${type}`);
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

export function applyBiquad(data, type, f0, sr, q, gainDb) {
  const [b0, b1, b2, a1, a2] = biquadCoefs(type, f0, sr, q, gainDb);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    data[i] = y;
  }
  return data;
}

// Piccolo generatore pseudo-casuale deterministico: le IR sono uguali a ogni avvio.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296 - 0.5;
  };
}

/**
 * Modelli di cassa sintetici. Non sostituiscono una IR reale (puoi caricarne una
 * in formato .wav dall'interfaccia), ma danno la tipica risposta "a cassa":
 * taglio dei bassi profondi, risonanza, presenza a 2-3 kHz e taglio netto sopra i 5 kHz.
 */
export const CABINETS = {
  '4x12': {
    label: '4x12 chiusa (moderna)',
    filters: [
      ['highpass', 70, 0.8],
      ['peaking', 105, 1.4, 5],
      ['peaking', 420, 1.0, -4],
      ['peaking', 2400, 1.6, 5],
      ['peaking', 3800, 3.0, -3],
      ['lowpass', 4800, 0.9],
      ['lowpass', 5600, 0.7],
    ],
    reflections: [[0.0011, 0.25], [0.0023, -0.15]],
  },
  '2x12': {
    label: '2x12 (britannica)',
    filters: [
      ['highpass', 85, 0.8],
      ['peaking', 130, 1.3, 3],
      ['peaking', 900, 1.2, 2],
      ['peaking', 2800, 1.8, 4],
      ['lowpass', 5600, 0.8],
      ['lowpass', 6500, 0.7],
    ],
    reflections: [[0.0009, 0.2], [0.0017, -0.1]],
  },
  '1x12': {
    label: '1x12 aperta (vintage)',
    filters: [
      ['highpass', 95, 0.7],
      ['peaking', 160, 1.0, 2],
      ['peaking', 1200, 1.0, 2],
      ['peaking', 3200, 2.0, 3],
      ['lowpass', 6200, 0.8],
      ['lowpass', 7500, 0.7],
    ],
    reflections: [[0.0007, 0.3], [0.0031, 0.2], [0.0045, -0.12]],
  },
};

export function makeCabinetIR(model, sampleRate, length = 2048) {
  const spec = CABINETS[model] || CABINETS['4x12'];
  const ir = new Float32Array(length);
  ir[0] = 1;
  for (const [delay, gain] of spec.reflections) {
    const idx = Math.round(delay * sampleRate);
    if (idx < length) ir[idx] += gain * 0.4; // riflessioni leggere: niente effetto "scatola"
  }
  // Un filo di "rumore di cono" smorzato rende la risposta meno sterile.
  const rand = rng(1234);
  for (let i = 1; i < length; i++) ir[i] += rand() * 0.02 * Math.exp(-i / (0.003 * sampleRate));

  for (const [type, f, q, g] of spec.filters) applyBiquad(ir, type, f, sampleRate, q, g || 0);

  // Dissolvenza finale per evitare click alla fine dell'IR.
  const fade = Math.min(256, length);
  for (let i = 0; i < fade; i++) ir[length - 1 - i] *= i / fade;
  return normalizeEnergy(ir);
}

/** Scala l'IR in modo che abbia energia unitaria (livello simile con IR diverse). */
export function normalizeEnergy(data, target = 1) {
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
  const scale = sum > 0 ? target / Math.sqrt(sum) : 1;
  for (let i = 0; i < data.length; i++) data[i] *= scale;
  return data;
}

/** IR di riverbero stereo: rumore con decadimento esponenziale e attenuazione degli acuti. */
export function makeReverbIR(sampleRate, seconds = 2, seed = 42) {
  const length = Math.max(1, Math.round(sampleRate * seconds));
  const preDelay = Math.round(0.012 * sampleRate);
  const channels = [new Float32Array(length), new Float32Array(length)];
  channels.forEach((data, ch) => {
    const rand = rng(seed + ch * 101);
    for (let i = preDelay; i < length; i++) {
      const t = (i - preDelay) / length;
      data[i] = rand() * 2 * Math.pow(1 - t, 4);
    }
    applyBiquad(data, 'lowpass', 6000, sampleRate, 0.7);
    applyBiquad(data, 'highpass', 150, sampleRate, 0.7);
    normalizeEnergy(data);
  });
  return channels;
}
