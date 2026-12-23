// Manopole, cursori e interruttori collegati a un parametro.
import { Control } from './knob.js';
import { h, pressed, svg, text } from './dom.js';
import { t } from './i18n.js';
import { show } from './catalog.js';

const TICKS = Array.from({ length: 11 }, (_, i) => {
  const a = (-225 + i * 27) * Math.PI / 180;
  const at = (r) => `${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)}`;
  return `M${at(40)}L${at(46)}`;
}).join('');
const DIAL = `<svg viewBox="0 0 100 100" aria-hidden="true"><path class="ticks" d="${TICKS}"/>
  <circle class="shade" cx="50" cy="53" r="34"/><circle class="cap" cx="50" cy="50" r="34"/><circle class="rim" cx="50" cy="50" r="27"/>
  <g class="hand"><path d="M50 18V38"/></g></svg>`;

export class Widgets {
  constructor(store, set) {
    this.store = store;
    this.set = set; // (id, valore) => scrive nel motore
  }

  _control(el, id, label, paint, { onSet, format = show, ...more } = {}) {
    const p = this.store.param(id);
    Object.assign(el.dataset, { param: id });
    for (const [k, v] of [['role', 'slider'], ['tabindex', 0], ['aria-label', label], ['aria-valuemin', p.min], ['aria-valuemax', p.max]]) el.setAttribute(k, v);
    const control = new Control(el, p, {
      ...more,
      onSet: onSet ?? ((v) => this.set(id, v)),
      paint: (n, v) => {
        const s = format(p, v);
        el.setAttribute('aria-valuenow', String(+v.toFixed(2)));
        el.setAttribute('aria-valuetext', s);
        paint(n, s, v);
      },
    });
    this.store.watch([id], () => control.sync(this.store.get(id)));
    el.reset = () => control.reset();
    return control;
  }

  /**
   * value: 'below' mostra sempre il valore sotto il nome, 'hold' solo mentre la giri, al
   * posto del nome.
   */
  knob(id, label, { value = 'below', name = label, ...more } = {}) {
    const dial = h('div', { class: 'dial' }, svg(DIAL));
    const hand = dial.querySelector('.hand');
    const title = h('span', { class: 'knob-name' }, label);
    const out = h('span', { class: 'knob-value' });
    const el = h('div', { class: `knob ${value}` }, dial, title, out);
    this._control(dial, id, name, (n, s) => {
      hand.setAttribute('transform', `rotate(${(-135 + 270 * n).toFixed(2)} 50 50)`);
      text(out, s);
    }, { ...more, onHold: (on) => el.classList.toggle('held', on) });
    return el;
  }

  fader(id, label, more) {
    const HEIGHT = 300;
    const cap = h('span', { class: 'fader-cap' });
    const el = h('div', { class: 'fader', style: { height: `${HEIGHT + 14}px` } }, cap);
    const out = h('span', { class: 'fader-value' });
    this._control(el, id, `${label} Hz`, (n, s) => {
      cap.style.transform = `translateY(${((1 - n) * HEIGHT).toFixed(1)}px)`;
      text(out, s.replace(' dB', ''));
    }, { travel: HEIGHT, ...more });
    return h('div', { class: 'band' }, out, el, h('span', {}, label));
  }

  /** Interruttore con la spia. text: [acceso, spento]. */
  toggle(id, [on, off], cls = 'toggle') {
    const label = h('span', {}, off);
    const el = h('button', { class: cls, 'data-param': id, onclick: () => this.set(id, this.store.on(id) ? 0 : 1) }, h('i', { class: 'led' }), label);
    this.store.watch([id], () => {
      pressed(el, this.store.on(id));
      text(label, this.store.on(id) ? on : off);
    });
    return el;
  }

  footswitch(id, name) {
    const label = h('span', {});
    const el = h('button', { class: 'footswitch', 'data-param': id, 'aria-label': name, onclick: () => this.set(id, this.store.on(id) ? 0 : 1) }, h('i'), label);
    this.store.watch([id], () => {
      pressed(el, this.store.on(id));
      text(label, this.store.on(id) ? t('On') : t('Off'));
    });
    return el;
  }
}
