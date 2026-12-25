// La catena del segnale: riquadri, link e livelli. Fa anche da menu delle schermate.
import { AMPS, CABS, DRIVES, EFFECTS, PEDALS } from './catalog.js';
import { h, pressed, svg, text } from './dom.js';
import { t } from './i18n.js';
import { AMP_TILES, CAB_TILES, ampTile, cabTile, tileMotif } from './motifs.js';
import { LIMIT } from './status.js';

const CHAIN_WIDTH = 1190; // come min-width di .chain-in

function meter(label, hot) {
  const bar = h('div', { class: 'meter-bar' });
  const el = h('div', { class: 'meter', role: 'img', 'aria-label': label }, bar);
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
  const levels = { input: meter(t('Input level'), -3), output: meter(t('Output level'), LIMIT) };

  const tile = (label, color, watchOn, motif, name) => {
    const box = h('i', {}, motif);
    const title = h('span');
    const el = h('span', { class: 'mini', 'data-param': watchOn, title: t('Double-click to turn on or off') }, box, title);
    store.watch([watchOn], () => el.classList.toggle('on', store.on(watchOn)));
    el.style.setProperty('--color', color);
    if (typeof name === 'function') name(title); else text(title, label);
    return el;
  };
  const pedalTile = (id) => tile(t(PEDALS[id].short ?? PEDALS[id].name), PEDALS[id].tile ?? PEDALS[id].color, `${id}.on`, tileMotif(id));
  /** Un riquadro che cambia nome e disegno col modello. */
  const modelTile = (color, id, motif, look) => tile('', color, `${id}.on`, motif, (title) => store.watch([`${id}.model`], () => {
    const [name, d] = look(store.get(`${id}.model`));
    text(title, name);
    motif.firstElementChild.setAttribute('d', d);
  }));
  const SECTIONS = [
    { view: 'pitch', label: t('Pitch'), grow: 1.9, items: ['bend', 'drop'].map(pedalTile) },
    { view: 'drives', label: t('Drives'), grow: 2.5, items: DRIVES.flat().map(pedalTile), two: true },
    { view: 'amp', label: t('Amp'), grow: 1.3, items: [modelTile('var(--motif)', 'amp', ampTile(), (m) => [AMPS[m].name, AMP_TILES[m]])] },
    { view: 'cab', label: t('Cab'), grow: 1.4, items: [modelTile('var(--panel)', 'cab', cabTile(), (m) => [CABS[m] ?? t('Your IR'), CAB_TILES[m]])] },
    { view: 'eq', label: t('EQ'), grow: 1, items: [tile(t('8 bands'), '#5b7f86', 'eq.on', tileMotif('eq'))] },
    { view: 'effects', label: t('Effects'), grow: 2.3, items: EFFECTS.map(pedalTile) },
  ];
  /** Doppio clic: accende o spegne il pezzo sotto il mouse. Con un pezzo solo vale tutto il riquadro. */
  function flip(section, e) {
    const el = e.target.closest('.mini') ?? (section.items.length === 1 ? section.items[0] : null);
    if (el) set(el.dataset.param, store.on(el.dataset.param) ? 0 : 1);
  }
  for (const s of SECTIONS) {
    s.button = h('button', { class: `tile${s.two ? ' two' : ''}`, style: { '--grow': s.grow }, onclick: () => go(s.view), ondblclick: (e) => flip(s, e) }, h('b', {}, s.label), h('span', { class: 'minis' }, s.items));
  }
  const link = h('button', { class: 'link', 'data-param': 'cab.link', title: t('Changing the amp also changes the cab and the mics'), 'aria-label': t('Link between amp and cab'), onclick: () => set('cab.link', store.on('cab.link') ? 0 : 1) },
    svg('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 7H7a5 5 0 0 0 0 10h3M14 7h3a5 5 0 0 1 0 10h-3M8.5 12h7"/></svg>'), h('span', {}, t('Link')));
  store.watch(['cab.link'], () => pressed(link, store.on('cab.link')));
  const tiles = SECTIONS.map((s) => s.button);
  tiles.splice(3, 0, link);
  const chain = h('nav', { class: 'chain', 'aria-label': t('Signal chain') }, h('div', { class: 'chain-in' },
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
