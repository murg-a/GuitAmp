// Manopola rotante: trascina in verticale (Shift = regolazione fine),
// rotellina del mouse, frecce da tastiera, doppio clic = valore di default.

const ANGLE = 135; // gradi a sinistra e a destra dello zero

export class Knob {
  constructor(parent, { label, min = 0, max = 10, step = 0.1, value = 5, defaultValue,
    format = (v) => v.toFixed(1), onChange = () => {} }) {
    Object.assign(this, { min, max, step, format, onChange });
    this.defaultValue = defaultValue ?? value;

    this.el = document.createElement('div');
    this.el.className = 'knob';
    this.el.innerHTML = `
      <div class="knob-dial" tabindex="0" role="slider" aria-label="${label}"
           aria-valuemin="${min}" aria-valuemax="${max}">
        <div class="knob-cap"><div class="knob-pointer"></div></div>
      </div>
      <div class="knob-label">${label}</div>
      <div class="knob-value"></div>`;
    parent.appendChild(this.el);
    this.dial = this.el.querySelector('.knob-dial');
    this.cap = this.el.querySelector('.knob-cap');
    this.valueEl = this.el.querySelector('.knob-value');

    this._bind();
    this.setValue(value, false);
  }

  setValue(v, emit = true) {
    const clamped = Math.min(this.max, Math.max(this.min, v));
    const stepped = Math.round(clamped / this.step) * this.step;
    const value = Number(stepped.toFixed(4));
    if (value === this.value) return;
    this.value = value;
    const t = (value - this.min) / (this.max - this.min);
    this.cap.style.transform = `rotate(${-ANGLE + t * 2 * ANGLE}deg)`;
    this.valueEl.textContent = this.format(value);
    this.dial.setAttribute('aria-valuenow', String(value));
    if (emit) this.onChange(value);
  }

  _bind() {
    const range = this.max - this.min;
    let startY = 0;
    let startV = 0;

    this.dial.addEventListener('pointerdown', (e) => {
      this.dial.setPointerCapture(e.pointerId);
      startY = e.clientY;
      startV = this.value;
      this.el.classList.add('active');
    });
    this.dial.addEventListener('pointermove', (e) => {
      if (!this.dial.hasPointerCapture(e.pointerId)) return;
      const sensitivity = e.shiftKey ? 600 : 150; // pixel per l'intera corsa
      this.setValue(startV + ((startY - e.clientY) / sensitivity) * range);
    });
    const end = (e) => {
      if (this.dial.hasPointerCapture(e.pointerId)) this.dial.releasePointerCapture(e.pointerId);
      this.el.classList.remove('active');
    };
    this.dial.addEventListener('pointerup', end);
    this.dial.addEventListener('pointercancel', end);
    this.dial.addEventListener('dblclick', () => this.setValue(this.defaultValue));
    this.dial.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.setValue(this.value - Math.sign(e.deltaY) * this.step * (e.shiftKey ? 1 : 5));
    }, { passive: false });
    this.dial.addEventListener('keydown', (e) => {
      const delta = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
      if (delta) {
        e.preventDefault();
        this.setValue(this.value + delta * this.step * (e.shiftKey ? 1 : 5));
      }
    });
  }
}
