// Pedaliera di distorsioni: quattro pedali modellati sul circuito, in serie, nell'ordine
// scelto. Gira nel thread audio (AudioWorklet).
//
// Tutta la parte non lineare lavora a 4x la frequenza della scheda (192 kHz a 48 kHz):
// le armoniche generate dal clipping restano sotto la frequenza di Nyquist e non
// "ripiegano" nel suono (aliasing). Filtro anti-aliasing: ellittico di ordine 10,
// banda passante piatta fino a 0.4·fs (19.2 kHz a 48 kHz), -80 dB da 0.5·fs.
// I coefficienti sono normalizzati sulla frequenza, quindi valgono a 44.1, 48, 96 kHz.
//
// Il segnale digitale viene trattato come una tensione: 1.0 (0 dBFS) = 4 V. Così le
// soglie dei diodi (circa 0.6 V) e i guadagni degli stadi sono quelli dei circuiti veri,
// e una chitarra che arriva a -20 dBFS spinge i pedali come una chitarra vera.

const OS = 4;
const VOLTS = 4;
const AA_SOS = [
  [0.00043709252127111425, 0.0004617487147687844, 0.00043709252127111425, -1.5775484415396304, 0.6370320769684118],
  [1.0, -0.7841985949560875, 1.0, -1.5748018308661706, 0.730445042622495],
  [1.0, -1.2863228108399638, 1.0, -1.5734241898452892, 0.841907183847149],
  [1.0, -1.4423922676913197, 1.0, -1.5777213434383999, 0.9240877620538146],
  [1.0, -1.4928184823116069, 1.0, -1.5927480132956326, 0.9779258934823137],
];

/** Cascata di biquad in forma diretta II trasposta. */
class Cascade {
  constructor(sos) {
    this.c = sos.map((s) => Float64Array.from(s));
    this.z = sos.map(() => new Float64Array(2));
  }

  run(x) {
    const c = this.c;
    const z = this.z;
    for (let i = 0; i < c.length; i++) {
      const k = c[i];
      const s = z[i];
      const y = k[0] * x + s[0];
      s[0] = k[1] * x - k[3] * y + s[1];
      s[1] = k[2] * x - k[4] * y;
      x = y;
    }
    return x;
  }

  reset() { for (const s of this.z) s.fill(0); }
}

/** Filtro del primo ordine (trasformata bilineare, topologia TPT): passa-basso e passa-alto. */
class OnePole {
  constructor() { this.g = 0; this.s = 0; }
  set(fc, fs) {
    const g = Math.tan(Math.PI * Math.min(fc, fs * 0.45) / fs);
    this.g = g / (1 + g);
  }
  lp(x) {
    const v = (x - this.s) * this.g;
    const y = v + this.s;
    this.s = y + v;
    return y;
  }
  hp(x) { return x - this.lp(x); }
  reset() { this.s = 0; }
}

/** Biquad RBJ (picco). */
class Peak {
  constructor() {
    this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0;
    this.z1 = 0; this.z2 = 0;
  }
  set(f, q, db, fs) {
    const A = Math.pow(10, db / 40);
    const w = (2 * Math.PI * f) / fs;
    const alpha = Math.sin(w) / (2 * q);
    const cw = Math.cos(w);
    const a0 = 1 + alpha / A;
    this.b0 = (1 + alpha * A) / a0;
    this.b1 = (-2 * cw) / a0;
    this.b2 = (1 - alpha * A) / a0;
    this.a1 = (-2 * cw) / a0;
    this.a2 = (1 - alpha / A) / a0;
  }
  run(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
  reset() { this.z1 = 0; this.z2 = 0; }
}

// ---------- Caratteristiche dei diodi ----------
// Ogni clipper usa anche l'antialiasing con antiderivata (ADAA del primo ordine):
// invece di f(x) campione per campione, la media di f tra il campione precedente e
// quello attuale, (F(x) − F(x₋₁)) / (x − x₋₁). Toglie quasi tutto l'aliasing che
// resta dopo il sovracampionamento, anche con Distortion al massimo.

/** Coppia di diodi nella retroazione di un operazionale (Tube Screamer, Bluesbreaker):
 *  ginocchio morbido, la tensione continua a salire piano oltre la soglia. */
class SoftDiode {
  constructor(vd) { this.vd = vd; this.prev = 0; }
  run(u) {
    const s = u / this.vd;
    const p = this.prev;
    this.prev = s;
    const d = s - p;
    // f(s) = s / sqrt(1 + s²), F(s) = sqrt(1 + s²)
    const y = Math.abs(d) < 1e-5
      ? ((s + p) / 2) / Math.sqrt(1 + ((s + p) / 2) ** 2)
      : (Math.sqrt(1 + s * s) - Math.sqrt(1 + p * p)) / d;
    return this.vd * y;
  }
  reset() { this.prev = 0; }
}

// log(cosh(x)), senza overflow: antiderivata di tanh.
const logCosh = (x) => {
  const a = Math.abs(x);
  return a + Math.log1p(Math.exp(-2 * a)) - Math.LN2;
};

/** Clipper a tanh (diodi verso massa, giunzioni dei transistor): più duro del precedente. */
class TanhClip {
  constructor(v, bias = 0) { this.v = v; this.bias = bias; this.off = Math.tanh(bias); this.prev = bias; }
  run(u) {
    const s = u / this.v + this.bias;
    const p = this.prev;
    this.prev = s;
    const d = s - p;
    const y = Math.abs(d) < 1e-5 ? Math.tanh((s + p) / 2) : (logCosh(s) - logCosh(p)) / d;
    return this.v * (y - this.off);
  }
  reset() { this.prev = this.bias; }
}

// Potenziometro logaritmico (curva "A"): 0..1 -> 0..1.
const audioTaper = (t) => (Math.pow(10, 2 * t) - 1) / 99;
// Manopola Level/Volume 0..10: 5 = volume invariato, 10 = +15 dB, 0 = muto.
const levelGain = (v) => (v <= 0.05 ? 0 : Math.pow(10, (v >= 5 ? (v - 5) * 3 : (v - 5) * 5) / 20));

// ---------- I pedali ----------
// Ognuno ha knobs (valori 0..10 come sul pedale vero), update(fs) che ricalcola i
// coefficienti e tick(x) che elabora un campione (in volt) alla frequenza sovracampionata.

/** Green Screamer: Ibanez TS808 Tube Screamer. */
class Screamer {
  constructor() {
    this.knobs = { drive: 5, tone: 5, level: 5 };
    this.inHp = new OnePole(); // ingresso, 1 µF
    this.clipHp = new OnePole(); // 4.7k + 47 nF = 720 Hz: da qui la "gobba" sui medi
    this.fbLp = new OnePole(); // 51 pF in parallelo a 51k + Drive
    this.toneLp = new OnePole(); // passa-basso fisso 1k + 220 nF = 723 Hz
    this.toneHp = new OnePole(); // stadio attivo del Tone
    this.clip = new SoftDiode(0.55); // 1N914
    this.out = 1;
    this.tilt = 0;
  }

  update(fs) {
    const k = this.knobs;
    this.inHp.set(20, fs);
    this.clipHp.set(720, fs);
    const rDrive = 500e3 * audioTaper(k.drive / 10);
    this.gain = (51e3 + rDrive) / 4.7e3; // da 11 (Drive a zero) a 117
    this.fbLp.set(1 / (2 * Math.PI * (51e3 + rDrive) * 51e-12), fs);
    this.toneLp.set(723, fs);
    this.toneHp.set(1000, fs);
    // Tone: da circa -15 dB a +15 dB sopra il kHz, piatto a metà corsa.
    this.tilt = Math.pow(10, ((k.tone - 5) * 2.98) / 20) - 1;
    this.out = levelGain(k.level) * 0.62;
  }

  tick(x) {
    x = this.inHp.hp(x);
    // Amplificatore non invertente: uscita = ingresso + tensione sui diodi.
    // Le basse frequenze passano pulite a guadagno 1: per questo il TS stringe il suono.
    const u = this.fbLp.lp(this.gain * this.clipHp.hp(x));
    let y = x + this.clip.run(u);
    y = this.toneLp.lp(y);
    y += this.tilt * this.toneHp.hp(y);
    y = 4.5 * Math.tanh(y / 4.5); // alimentazione a 9 V
    return y * this.out;
  }

  reset() { for (const f of [this.inHp, this.clipHp, this.fbLp, this.toneLp, this.toneHp, this.clip]) f.reset(); }
}

/** Chainsaw: Boss HM-2 (made in Japan), con in più la manopola Doma. */
class Chainsaw {
  constructor() {
    this.knobs = { dist: 6, low: 7, high: 7, tame: 0, level: 5 };
    this.inHp = new OnePole();
    this.lp1 = new OnePole();
    this.hp2 = new OnePole();
    this.lp2 = new OnePole();
    this.post = new OnePole();
    this.post2 = new OnePole();
    // Color Mix: Low = risonanza a 87 Hz, High = due risonanze sfalsate a 960 Hz e 1.3 kHz.
    this.low = new Peak();
    this.high1 = new Peak();
    this.high2 = new Peak();
    this.clip1 = new TanhClip(0.6);
    this.clip2 = new TanhClip(0.6);
    this.out = 1;
  }

  update(fs) {
    const k = this.knobs;
    const tame = k.tame / 10; // 0 = HM-2 originale, 1 = molto più controllato
    this.inHp.set(70 + tame * 90, fs); // meno bassi dentro il clipping: palm mute più stretto
    this.gain1 = 2 + 400 * audioTaper(k.dist / 10);
    this.lp1.set(7000, fs);
    this.hp2.set(110, fs);
    this.lp2.set(5200, fs);
    this.gain2 = 6;
    // Doma riduce di metà le spinte del Color Mix (non i tagli) e stringe il basso.
    const boost = (db) => (db > 0 ? db * (1 - 0.5 * tame) : db);
    const lowDb = boost((k.low - 5) * 3);
    const highDb = boost((k.high - 5) * 2.4);
    this.low.set(87 + tame * 23, 1.1 + tame * 0.5, lowDb, fs);
    this.high1.set(960, 1.4, highDb, fs);
    this.high2.set(1300, 1.4, highDb, fs);
    this.post.set(8500 - tame * 3000, fs); // e smussa la "zanzara" sugli acuti
    this.post2.set(8500 - tame * 3000, fs);
    this.out = levelGain(k.level) * 0.3 * (1 + 0.6 * tame); // Doma non abbassa il volume
  }

  tick(x) {
    let u = this.lp1.lp(this.gain1 * this.inHp.hp(x));
    u = this.clip1.run(u);
    u = this.lp2.lp(this.gain2 * this.hp2.hp(u));
    u = this.clip2.run(u);
    u = this.high2.run(this.high1.run(this.low.run(u)));
    u = this.post2.lp(this.post.lp(u));
    return u * this.out;
  }

  reset() {
    for (const f of [this.inHp, this.lp1, this.hp2, this.lp2, this.post, this.post2,
      this.low, this.high1, this.high2, this.clip1, this.clip2]) f.reset();
  }
}

/** Blues Cream: Marshall Bluesbreaker / King of Tone, overdrive trasparente e dinamico. */
class Cream {
  constructor() {
    this.knobs = { gain: 4, tone: 5, volume: 5 };
    this.inHp = new OnePole();
    this.clipHp = new OnePole();
    this.fbLp = new OnePole();
    this.toneLp = new OnePole();
    this.post = new OnePole();
    this.clip = new SoftDiode(1.1);
    this.out = 1;
  }

  update(fs) {
    const k = this.knobs;
    this.inHp.set(30, fs);
    this.clipHp.set(160, fs); // taglio basso, niente gobba sui medi: suono pieno e trasparente
    this.gain = 1.5 + 55 * audioTaper(k.gain / 10);
    this.fbLp.set(6500, fs);
    this.toneLp.set(1100, fs);
    this.mix = 0.2 + (k.tone / 10) * 1.1; // Tone passivo: da scuro a brillante
    this.post.set(9000, fs);
    this.out = levelGain(k.volume) * 0.41;
  }

  tick(x) {
    x = this.inHp.hp(x);
    const u = this.fbLp.lp(this.gain * this.clipHp.hp(x));
    // Due diodi in serie per ramo (soglia più alta, ginocchio più morbido) e una piccola
    // asimmetria: armoniche pari, la "crema".
    let y = x + this.clip.run(u + 0.15) - 0.15 / Math.sqrt(1 + (0.15 / 1.1) ** 2);
    const lp = this.toneLp.lp(y);
    y = lp + this.mix * (y - lp);
    return this.post.lp(y) * this.out;
  }

  reset() { for (const f of [this.inHp, this.clipHp, this.fbLp, this.toneLp, this.post, this.clip]) f.reset(); }
}

/** Ram Fuzz: Electro-Harmonix Big Muff Pi "Ram's Head". */
class RamFuzz {
  constructor() {
    this.knobs = { sustain: 6, tone: 5, volume: 5 };
    this.inHp = new OnePole();
    this.inLp = new OnePole();
    this.hp1 = new OnePole();
    this.lp1 = new OnePole();
    this.hp2 = new OnePole();
    this.lp2 = new OnePole();
    this.toneLp = new OnePole(); // 39k + 10 nF = 408 Hz
    this.toneHp = new OnePole(); // 22k + 4 nF = 1.8 kHz: a metà corsa, buco sui medi a ~850 Hz
    this.outHp = new OnePole();
    this.clipIn = new TanhClip(1.6, 0.1);
    this.clip1 = new TanhClip(0.6, 0.08);
    this.clip2 = new TanhClip(0.6, 0.08);
    this.clipOut = new TanhClip(4.5);
    this.out = 1;
  }

  update(fs) {
    const k = this.knobs;
    this.inHp.set(25, fs);
    this.inLp.set(1600, fs);
    this.sustain = 0.03 + 0.97 * audioTaper(k.sustain / 10);
    this.hp1.set(55, fs);
    this.lp1.set(1780, fs);
    this.hp2.set(94, fs);
    this.lp2.set(1170, fs);
    this.toneLp.set(408, fs);
    this.toneHp.set(1800, fs);
    this.t = k.tone / 10;
    this.outHp.set(40, fs);
    this.out = levelGain(k.volume) * 0.28;
  }

  tick(x) {
    // Booster d'ingresso (transistor, ~17 dB): già satura un po', in modo asimmetrico.
    let u = this.inLp.lp(6.8 * this.inHp.hp(x));
    u = this.clipIn.run(u);
    u *= this.sustain;
    // Due stadi a transistor con diodi nella retroazione (~23 e ~25 dB).
    u = this.clip1.run(14 * this.lp1.lp(this.hp1.hp(u)));
    u = this.clip2.run(18 * this.lp2.lp(this.hp2.hp(u)));
    // Tone: miscela di passa-basso e passa-alto.
    const t = this.t;
    u = (1 - t) * this.toneLp.lp(u) + t * this.toneHp.hp(u);
    // Stadio d'uscita (~13 dB) che recupera la perdita del Tone.
    u = this.clipOut.run(4.5 * this.outHp.hp(u));
    return u * this.out;
  }

  reset() {
    for (const f of [this.inHp, this.inLp, this.hp1, this.lp1, this.hp2, this.lp2,
      this.toneLp, this.toneHp, this.outHp, this.clipIn, this.clip1, this.clip2, this.clipOut]) f.reset();
  }
}

const PEDAL_TYPES = { ts: Screamer, hm: Chainsaw, bb: Cream, bm: RamFuzz };
const RAMP = 0.015; // s: accensione/spegnimento senza click

class PedalboardProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.fs = sampleRate * OS;
    this.pedals = {};
    for (const [id, Type] of Object.entries(PEDAL_TYPES)) {
      const p = new Type();
      p.on = false;
      p.mix = 0; // 0 = bypass, 1 = acceso (rampa)
      p.target = { ...p.knobs };
      p.dirty = true;
      this.pedals[id] = p;
    }
    this.order = Object.keys(PEDAL_TYPES);
    this.up = new Cascade(AA_SOS);
    this.down = new Cascade(AA_SOS);
    this.osMix = 0; // dissolvenza tra segnale diretto e percorso sovracampionato
    this.mixStep = 1 / (RAMP * this.fs);
    this.osStep = 1 / (RAMP * sampleRate);
    this.port.onmessage = (e) => this._message(e.data);
  }

  _message(data) {
    if (Array.isArray(data.order)) {
      const valid = data.order.filter((id) => PEDAL_TYPES[id]);
      if (valid.length === this.order.length) this.order = valid;
    }
    for (const id of Object.keys(PEDAL_TYPES)) {
      const src = data[id];
      if (!src) continue;
      const p = this.pedals[id];
      if (typeof src.on === 'boolean') {
        if (src.on && !p.on && p.mix === 0) p.reset();
        p.on = src.on;
      }
      for (const k of Object.keys(p.knobs)) {
        if (Number.isFinite(src[k])) p.target[k] = Math.min(10, Math.max(0, src[k]));
      }
      p.dirty = true;
    }
  }

  /** Avvicina le manopole al valore richiesto (niente scatti) e aggiorna i coefficienti. */
  _smoothKnobs() {
    for (const id of this.order) {
      const p = this.pedals[id];
      if (!p.dirty) continue;
      let moving = false;
      for (const k of Object.keys(p.knobs)) {
        const d = p.target[k] - p.knobs[k];
        if (Math.abs(d) > 0.002) {
          p.knobs[k] += d * 0.25; // ~10 ms a 48 kHz
          moving = true;
        } else p.knobs[k] = p.target[k];
      }
      p.update(this.fs);
      p.dirty = moving;
    }
  }

  process(inputs, outputs) {
    const input = inputs[0] && inputs[0][0];
    const output = outputs[0][0];
    if (!input) {
      output.fill(0);
      return true;
    }
    this._smoothKnobs();

    const active = this.order.map((id) => this.pedals[id]).filter((p) => p.on || p.mix > 0);
    const wantOs = active.length > 0;
    if (!wantOs && this.osMix === 0) {
      output.set(input);
      return true;
    }

    const up = this.up;
    const down = this.down;
    const mixStep = this.mixStep;
    for (let i = 0; i < input.length; i++) {
      const dry = input[i];
      const xin = dry * VOLTS * OS;
      let y = 0;
      for (let s = 0; s < OS; s++) {
        // Zero-stuffing + filtro: interpolazione a 4x.
        let x = up.run(s === 0 ? xin : 0) + 1e-20; // la costante evita i numeri denormali
        for (let j = 0; j < active.length; j++) {
          const p = active[j];
          if (p.on) { if (p.mix < 1) p.mix = Math.min(1, p.mix + mixStep); } else p.mix = Math.max(0, p.mix - mixStep);
          x = p.mix === 1 ? p.tick(x) : x + p.mix * (p.tick(x) - x);
        }
        y = down.run(x);
      }
      y /= VOLTS;
      if (wantOs) this.osMix = Math.min(1, this.osMix + this.osStep);
      else this.osMix = Math.max(0, this.osMix - this.osStep);
      output[i] = dry + this.osMix * (y - dry);
    }
    if (this.osMix === 0) { up.reset(); down.reset(); }
    return true;
  }
}

registerProcessor('pedalboard', PedalboardProcessor);
