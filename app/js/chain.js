// La catena del segnale: riquadri, link e livelli. Fa anche da menu delle schermate.
import { AMPS, CABS, DRIVES, EFFECTS, PEDALS } from './catalog.js';
import { h, pressed, svg, text } from './dom.js';
import { LIMIT } from './status.js';

const CHAIN_WIDTH = 1190; // come min-width di .chain-in

function meter(label, hot) {
  const bar = h('div', { class: 'meter-bar' });
  const el = h('div', { class: 'meter', role: 'img', 'aria-label': `Livello ${label}` }, bar);
  let level = 0;
  return {
    el,
    set(peak, now = false) {
      level = now ? peak : Math.max(peak, level * 0.86);
      const db = 20 * Math.log10(level + 1e-9);
      bar.style.transform = `scaleY(${Math.min(1, Math.max(0, (db + 60) / 60)).toFixed(3)})`;
      bar.classList.toggle('hot', db > hot);
    },
  };
}

/** go(schermata) la apre. */
export function signalChain({ store, set, ui }, go) {
  const levels = { input: meter('in ingresso', -3), output: meter('in uscita', LIMIT) };

  const tile = (label, color, watchOn, name) => {
    const box = h('i');
    const title = h('span');
    const el = h('span', { class: 'mini', 'data-param': watchOn, title: 'Doppio clic per accendere o spegnere' }, box, title);
    store.watch([watchOn], () => el.classList.toggle('on', store.on(watchOn)));
    el.style.setProperty('--color', color);
    if (typeof name === 'function') name(title); else text(title, label);
    return el;
  };
  const pedalTile = (id) => tile(PEDALS[id].short ?? PEDALS[id].name, PEDALS[id].tile ?? PEDALS[id].color, `${id}.on`);
  const SECTIONS = [
    { view: 'pitch', label: 'Pitch', grow: 1.9, items: ['bend', 'drop'].map(pedalTile) },
    { view: 'drives', label: 'Distorsioni', grow: 2.5, items: DRIVES.flat().map(pedalTile), two: true },
    { view: 'amp', label: 'Ampli', grow: 1.3, items: [tile('', 'var(--motif)', 'amp.on', (t) => store.watch(['amp.model'], () => text(t, AMPS[store.get('amp.model')].name)))] },
    { view: 'cab', label: 'Cassa', grow: 1.4, items: [tile('', 'var(--panel)', 'cab.on', (t) => store.watch(['cab.model'], () => text(t, CABS[store.get('cab.model')] ?? 'La tua IR')))] },
    { view: 'eq', label: 'EQ', grow: 1, items: [tile('8 bande', '#5b7f86', 'eq.on')] },
    { view: 'effects', label: 'Effetti', grow: 2.3, items: EFFECTS.map(pedalTile) },
  ];
  /** Doppio clic: accende o spegne il pezzo sotto il mouse. Con un pezzo solo vale tutto il riquadro. */
  function flip(section, e) {
    const el = e.target.closest('.mini') ?? (section.items.length === 1 ? section.items[0] : null);
    if (el) set(el.dataset.param, store.on(el.dataset.param) ? 0 : 1);
  }
  for (const s of SECTIONS) {
    s.button = h('button', { class: `tile${s.two ? ' two' : ''}`, style: { '--grow': s.grow }, onclick: () => go(s.view), ondblclick: (e) => flip(s, e) }, h('b', {}, s.label), h('span', { class: 'minis' }, s.items));
  }
  const link = h('button', { class: 'link', 'data-param': 'cab.link', title: 'Cambiando ampli cambiano anche cassa e microfoni', 'aria-label': 'Link tra ampli e cassa', onclick: () => set('cab.link', store.on('cab.link') ? 0 : 1) },
    svg('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 7H7a5 5 0 0 0 0 10h3M14 7h3a5 5 0 0 1 0 10h-3M8.5 12h7"/></svg>'), h('span', {}, 'Link'));
  store.watch(['cab.link'], () => pressed(link, store.on('cab.link')));
  const tiles = SECTIONS.map((s) => s.button);
  tiles.splice(3, 0, link);
  const chain = h('nav', { class: 'chain', 'aria-label': 'Catena del segnale' }, h('div', { class: 'chain-in' },
    h('div', { class: 'end' }, levels.input.el, ui.knob('input.level', 'Input')), tiles,
    h('div', { class: 'end' }, ui.knob('output.level', 'Output'), levels.output.el)));

  // La catena si vede sempre intera: se la finestra è stretta si rimpicciolisce. Sotto due terzi non
  // si leggerebbe più, e da lì si scorre.
  const chainIn = chain.firstElementChild;
  new ResizeObserver(() => {
    const style = getComputedStyle(chain);
    const room = chain.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    chainIn.style.zoom = String(Math.min(1, Math.max(0.65, room / CHAIN_WIDTH)));
  }).observe(chain);

  /** Segna la schermata aperta; null se nessuna. */
  const mark = (view) => { for (const s of SECTIONS) s.button.toggleAttribute('aria-current', s.view === view); };
  return { el: chain, levels, mark };
}
