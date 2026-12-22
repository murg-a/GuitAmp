// Il peso delle manopole. Le costanti stanno solo qui: per una manopola più dura o più
// morbida si cambiano questi numeri (sezione 8 del documento tecnico).
export const FEEL = {
  travel: 300, // pixel per l'intera corsa
  fine: 1500, // pixel per l'intera corsa con Shift
  grip: 4, // pixel di resistenza prima che la manopola parta
  notch: 8, // pixel di sosta sul valore predefinito
  lag: 60, // ms di ritardo morbido con cui segue la mano
  step: 0.01, // frecce e uno scatto di rotellina, in frazione della corsa
  fineStep: 0.002, // lo stesso con Shift
  page: 0.1, // Pag su e Pag giù
};

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

export const toNorm = (p, v) => clamp(p.log ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min));
export const fromNorm = (p, n) => (p.log ? p.min * (p.max / p.min) ** n : p.min + n * (p.max - p.min));

/** Un trascinamento: trasforma pixel in posizione (0–1), con resistenza e tacca. */
export class Drag {
  constructor(value, rest, travel = FEEL.travel) {
    this.value = value;
    this.travel = travel;
    // Agli estremi c'è già il fine corsa: lì la tacca non serve.
    this.rest = rest > 0 && rest < 1 ? rest : null;
    this.notch = this.rest === null ? 0 : FEEL.notch;
    this.held = 0;
    this.loose = false;
    this.at = null;
  }

  move(px, fine = false) {
    if (!this.loose) {
      this.held += px;
      if (Math.abs(this.held) <= FEEL.grip) return this.value;
      px = this.held - Math.sign(this.held) * FEEL.grip;
      this.loose = true;
    }
    if (fine) {
      this.value = clamp(this.value + px / Math.max(FEEL.fine, this.travel));
      this.at = null;
    } else {
      this.at = clamp((this.at ?? this._place(this.value)) + px, 0, this.travel + this.notch);
      this.value = this._read(this.at);
    }
    return this.value;
  }

  _place(v) {
    if (this.rest === null) return v * this.travel;
    if (Math.abs(v - this.rest) < 1e-6) return this.rest * this.travel + this.notch / 2;
    return v * this.travel + (v > this.rest ? this.notch : 0);
  }

  _read(at) {
    if (this.rest === null) return at / this.travel;
    const r = this.rest * this.travel;
    if (at < r) return at / this.travel;
    return at <= r + this.notch ? this.rest : (at - this.notch) / this.travel;
  }
}

const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

/**
 * Rende el un comando per il parametro p: mouse, dito, rotellina e tastiera.
 * onSet(valore) scrive nel motore, paint(posizione, valore) disegna, onHold(sì/no) segnala la presa.
 */
export class Control {
  constructor(el, p, { onSet, paint, onHold = () => {}, travel }) {
    Object.assign(this, { el, p, onSet, paint, onHold, travel });
    this.rest = toNorm(p, p.default);
    this.target = this.shown = this.rest;
    this.sent = p.default;
    this.quietAt = 0;
    this.pending = null;
    this._bind();
    paint(this.shown, p.default);
  }

  /** Il valore arriva dal motore: preset, link, MIDI o un'altra manopola. */
  sync(value) {
    const wait = this.quietAt - performance.now();
    if (this.drag || this.hand || wait > 0) {
      // Mentre la mano muove, il motore racconta ancora il valore di un attimo fa.
      this.pending = value;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this._late(), Math.max(wait, 50));
      return;
    }
    if (Math.abs(value - this.sent) < 1e-6 * (this.p.max - this.p.min)) return;
    this.sent = value;
    this.target = toNorm(this.p, value);
    this._run();
  }

  _late() {
    if (this.pending === null) return;
    const v = this.pending;
    this.pending = null;
    this.sync(v);
  }

  _turn(n) {
    n = clamp(n);
    const steps = this.p.type === 'int' ? this.p.max - this.p.min : 1000;
    if (Math.abs(n - this.rest) > 1e-6) n = Math.round(n * steps) / steps;
    if (n === this.target) return;
    this.target = n;
    this.hand = true;
    this._run();
  }

  _run() {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame((t) => this._tick(t));
  }

  _tick(t) {
    this.frame = 0;
    const gap = this.target - this.shown;
    const dt = Math.max(0, t - this.last);
    this.last = t;
    this.shown = still?.matches || Math.abs(gap) < 0.0008 ? this.target : this.shown + gap * (1 - Math.exp(-dt / FEEL.lag));
    const done = this.shown === this.target;
    let v = done && this.target === this.rest ? this.p.default : fromNorm(this.p, this.shown);
    if (this.p.type === 'int') v = Math.round(v);
    if (this.hand && v !== this.sent) {
      // Il suono segue la manopola che si vede, inerzia compresa.
      this.sent = v;
      this.quietAt = performance.now() + 200;
      this.onSet(v);
    }
    this.paint(this.shown, this.hand || done ? v : this.sent);
    if (done) this.hand = false;
    else this.frame = requestAnimationFrame((n) => this._tick(n));
  }

  reset() { this._turn(this.rest); }

  _bind() {
    const { el } = this;
    let x = 0;
    let y = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      el.setPointerCapture(e.pointerId);
      ({ clientX: x, clientY: y } = e);
      this.drag = new Drag(this.target, this.rest, this.travel);
      this.onHold(true);
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const px = (y - e.clientY) + (this.travel ? 0 : e.clientX - x);
      ({ clientX: x, clientY: y } = e);
      this._turn(this.drag.move(px, e.shiftKey));
    });
    const release = () => {
      if (!this.drag) return;
      this.drag = null;
      this.onHold(false);
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);
    el.addEventListener('dblclick', () => this.reset());

    const nudge = (fine) => (this.p.type === 'int' ? 1 / (this.p.max - this.p.min) : fine ? FEEL.fineStep : FEEL.step);
    let wheel = 0;
    el.addEventListener('wheel', (e) => {
      // Solo dopo aver cliccato la manopola: scorrendo la pagina il suono non cambia.
      if (document.activeElement !== el) return;
      e.preventDefault();
      const d = e.deltaY || e.deltaX; // con Shift alcuni sistemi girano l'asse
      wheel -= clamp(e.deltaMode ? d / 3 : d / 100, -3, 3);
      const n = this.p.type === 'int' ? Math.trunc(wheel) : wheel;
      wheel -= n;
      if (n) this._turn(this.target + n * nudge(e.shiftKey));
    }, { passive: false });
    el.addEventListener('keydown', (e) => {
      const to = {
        ArrowUp: nudge(e.shiftKey), ArrowRight: nudge(e.shiftKey), ArrowDown: -nudge(e.shiftKey), ArrowLeft: -nudge(e.shiftKey),
        PageUp: Math.max(FEEL.page, nudge()), PageDown: -Math.max(FEEL.page, nudge()), Home: -1, End: 1,
      }[e.key];
      if (to === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      this._turn(this.target + to);
    });
  }
}
