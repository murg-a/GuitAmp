// Le schermate: una per ogni riquadro della catena, più l'accordatore.
import { AMPS, AMP_KNOBS, BANDS, CABS, DRIVES, EFFECTS, PEDALS, USER_CAB, noteName, readPitch, signed } from './catalog.js';
import { h, pressed, svg, text } from './dom.js';
import { later, t } from './i18n.js';
import { toNorm } from './knob.js';

const all = (id) => PEDALS[id].rows.flat().map(([k]) => `${id}.${k}`);

// ---------- Ampli ----------
const MOTIFS = [
  (i) => `M-20 ${i * 9 - 14}${' q62 -34 125 0 t125 0'.repeat(5)}`,
  (i) => `M-50 ${270 + i * 11}L430 ${i * 11 - 30}L1050 ${270 + i * 11}`,
  (i) => { const r = 34 + i * 12; return `M${470 - r} 115a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`; },
].map((line) => Array.from({ length: 30 }, (_, i) => line(i)).join(''));
const TUBE = `<svg width="46" height="160" viewBox="0 0 46 160" aria-hidden="true">
  <g class="glow"><ellipse cx="23" cy="88" rx="20" ry="52" fill="#d9481c" opacity=".3"/><ellipse cx="23" cy="88" rx="15" ry="38" fill="#f0843f" opacity=".5"/></g>
  <path d="M4 150V36Q4 18 18 13L23 4L28 13Q42 18 42 36V150Z" fill="#fff" fill-opacity=".06" stroke="#fff" stroke-opacity=".5" stroke-width="1.5"/>
  <path d="M14 50H32V122H14Z" fill="#2c292d" stroke="#6e6972"/><path class="glow" d="M18 122V54M23 122V54M28 122V54" stroke="#ffb27a" stroke-width="1.8"/>
  <rect x="4" y="142" width="38" height="18" fill="#5e5a63"/></svg>`;

// Le valvole: un minimo quando l'ampli è acceso, poi più luce con la chitarra e con il gain.
// Ogni gradino ridisegna solo le valvole, e solo quando cambia: così pesa poco anche senza scheda video.
const GLOW = { idle: 0.34, steps: 10, every: 60, release: 0.72 };
function tubeGlow(head, store, host) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let level = 0;
  let drawn = -1;
  let last = 0;
  const draw = () => {
    const step = Math.round(level * GLOW.steps);
    if (step === drawn) return;
    drawn = step;
    head.style.setProperty('--glow', (GLOW.idle + (1 - GLOW.idle) * step / GLOW.steps).toFixed(2));
  };
  host.on('state', (s) => {
    const now = performance.now();
    if (now - last < GLOW.every || host.power !== 'on' || !head.offsetParent) return;
    last = now;
    const db = 20 * Math.log10(s.input + 1e-9) + (store.get('amp.gain') - 5) * 3;
    const drive = still.matches || !s.gateOpen ? 0 : Math.min(1, Math.max(0, (db + 45) / 40));
    level = Math.max(drive, level * GLOW.release);
    draw();
  });
  host.on('power', () => { level = 0; draw(); });
  draw();
}

export function ampView({ store, set, ui, host }) {
  const picks = AMPS.map((a, i) => h('button', { class: 'pill', onclick: () => set('amp.model', i) }, `${a.name} `, h('small', {}, a.kind)));
  const motif = svg(`<svg viewBox="0 0 1000 230" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path/></svg>`);
  const name = h('div', { class: 'amp-name' });
  const tubes = h('div', { class: 'tubes' }, [1, 2, 3, 4].map(() => svg(TUBE)));
  const head = h('div', { class: 'amp' },
    h('div', { class: 'grille' }, motif, name, tubes),
    h('div', { class: 'amp-panel' }, AMP_KNOBS.map(([id, label]) => ui.knob(id, label))));
  store.watch(['amp.model'], () => {
    const m = store.get('amp.model');
    picks.forEach((b, i) => pressed(b, i === m));
    text(name, AMPS[m].name);
    motif.firstElementChild.setAttribute('d', MOTIFS[m]);
  });
  store.watch(['amp.on'], () => head.classList.toggle('off', !store.on('amp.on')));
  tubeGlow(head, store, host);
  return h('section', { class: 'view amp-view', 'aria-label': t('Amp') },
    h('div', { class: 'row' }, h('div', { class: 'pills', role: 'group', 'aria-label': t('Amp') }, picks), ui.toggle('amp.on', [t('Amp on'), t('Amp bypassed')])),
    head);
}

// ---------- Pedali ----------
function pedal({ store, ui }, id, extra) {
  const p = PEDALS[id];
  const el = h('section', { class: 'pedal', 'aria-label': p.name, style: { '--color': p.color, '--ink': p.ink ?? '#fff' } },
    h('i', { class: 'led' }),
    h('div', { class: 'pedal-body' }, extra, p.rows.map((row) => h('div', { class: 'knobs' },
      row.map(([k, label]) => ui.knob(`${id}.${k}`, t(label), { value: 'hold', name: `${p.name}, ${t(label)}` }))))),
    h('h2', {}, p.name), h('span', { class: 'note' }, t(p.note)),
    ui.footswitch(`${id}.on`, p.name));
  store.watch([`${id}.on`], () => el.classList.toggle('on', store.on(`${id}.on`)));
  return el;
}

export function pitchView(app) {
  const { store } = app;
  const screen = (ids, read) => {
    const big = h('b');
    store.watch(ids, () => text(big, read()));
    return h('div', { class: 'screen' }, big, h('span', {}, t('semitones')));
  };
  const bend = pedal(app, 'bend', screen(['bend.position', 'bend.range'], () => signed(store.get('bend.position') * store.get('bend.range') / 100)));
  const drop = pedal(app, 'drop', screen(['drop.semitones'], () => signed(-store.get('drop.semitones'))));
  const note = drop.querySelector('.note');
  store.watch(['drop.semitones'], () => {
    const s = store.get('drop.semitones');
    text(note, s ? t('Standard tuning: the low E becomes {note}', { note: noteName(40 - s) }) : t('Tuning unchanged'));
  });
  return h('section', { class: 'view pitch-view', 'aria-label': t('Pitch') }, bend, drop);
}

export const drivesView = (app) => h('section', { class: 'view pedals-view', 'aria-label': t('Drives') },
  DRIVES.map((pair) => h('div', { class: 'pedal-group', style: { '--n': pair.length } }, pair.map((id) => pedal(app, id)))));

// Il disegno di ogni effetto nel tempo, dalle posizioni (0–10) delle sue manopole.
const SHAPES = {
  chorus([rate, depth, mix]) {
    const wave = (shift, w) => {
      const y = (x) => 100 + shift * 0.4 + 55 * Math.sin(x / (62 - rate * 4.4) + shift / 18);
      let a = '';
      let b = '';
      for (let x = 0; x <= 500; x += 5) {
        a += `${x ? 'L' : 'M'}${x} ${(y(x) - w).toFixed(1)}`;
        b = `L${x} ${(y(x) + w).toFixed(1)}${b}`;
      }
      return `${a}${b}Z`;
    };
    return wave(0, 4) + (mix > 0 ? wave(4 + depth * 4, 0.5 + mix * 0.35) : '');
  },
  delay([time, repeats, mix]) {
    let d = 'M0 200V10h10V200z';
    const step = 30 + time * 14;
    let high = mix * 18;
    for (let i = 1; i * step < 490 && high > 4; i++) {
      d += `M${i * step} 200v${-high}h22v${high}z`;
      high *= repeats * 0.09;
    }
    return d;
  },
  reverb([decay, , mix]) {
    const end = 80 + decay * 41;
    const top = mix * 18;
    return `M0 200V10h10V${200 - top}C${end * 0.25} ${200 - top * 0.65} ${end * 0.6} 196 ${end} 200z`;
  },
};
export function effectsView(app) {
  const { store } = app;
  return h('section', { class: 'view pedals-view', 'aria-label': t('Effects') }, h('div', { class: 'pedal-group', style: { '--n': 3 } }, EFFECTS.map((id) => {
    const shape = svg('<svg class="shape" viewBox="0 0 500 200" preserveAspectRatio="none" aria-hidden="true"><path/></svg>');
    const ids = all(id);
    store.watch(ids, () => shape.firstElementChild.setAttribute('d', SHAPES[id](ids.map((k) => 10 * toNorm(store.param(k), store.get(k))))));
    return pedal(app, id, shape);
  })));
}

// ---------- Cassa ----------
// Coordinate del disegno: 1–31 cm in orizzontale, dal centro (0) al bordo (10) in verticale.
const micX = (cm) => 175 + (cm - 1) / 30 * 340;
const micY = (pos) => 210 + pos * 16;
const coneDrawing = () => `<svg viewBox="0 30 700 360" role="group" aria-label="${t('Speaker cone seen from the side, with the two mics in front')}">
  <rect width="150" height="420" fill="#1f1e22"/><path class="tint-line" d="M150 20V400" stroke-width="5"/>
  <path d="M150 40L40 165V255L150 380Z" fill="#2f2d33" stroke="#d6d4da" stroke-width="2"/><path d="M135 57V363M112 83V337M88 110V310" stroke="#57545d" stroke-width="1.5"/>
  <rect x="8" y="150" width="44" height="120" rx="3" fill="#5e5a63"/><path class="tint" d="M62 165Q96 210 62 255Z"/>
  <g stroke="#5b5663" stroke-width="1.5" stroke-dasharray="3 7"><path d="M170 210H690M170 370H690"/></g>
  <g fill="#cfcbd6" font-size="15"><text x="684" y="200" text-anchor="end">${t('center of the cone')}</text><text x="684" y="362" text-anchor="end">${t('edge of the cone')}</text></g>
  <g class="mic" data-mic="cond" tabindex="0" role="button" aria-label="${t('Condenser: arrow keys to move it')}"><path d="M20 -36V-200" stroke="#6e6972" stroke-width="4"/><rect class="tint" y="-100" width="40" height="72" rx="3"/><path d="M0 -28H40V14Q40 30 20 30Q0 30 0 14Z" fill="#c9c9ce"/><path d="M10 -28V27M20 -28V30M30 -28V27M0 -12H40M0 4H40" stroke="#6e6972" stroke-width="1.5"/></g>
  <g class="mic" data-mic="dyn" tabindex="0" role="button" aria-label="${t('Dynamic: arrow keys to move it')}"><path d="M150 0Q190 0 200 60T300 300" fill="none" stroke="#6e6972" stroke-width="4"/><path d="M4 -20Q-4 0 4 20H40V-20Z" fill="#c9c9ce"/><path d="M14 -20V20M22 -20V20M30 -20V20" stroke="#6e6972" stroke-width="1.5"/><path class="tint" d="M40 -20L56 -13H150V13H56L40 20Z"/></g></svg>`;
const MICS = [['dyn', later('Dynamic')], ['cond', later('Condenser')]];

export function cabView({ store, set, ui, host, actions }) {
  const cone = svg(coneDrawing());
  let drag = null; // il microfono in mano: qui si disegna dove sta la mano, non dove dice il motore
  const place = (mic) => (drag?.mic === mic ? drag : { cm: store.get(`cab.${mic}.distance`), pos: store.get(`cab.${mic}.position`) });
  const cards = {};
  for (const [mic, name] of MICS) {
    const g = cone.querySelector(`[data-mic=${mic}]`);
    const info = h('small');
    const card = h('button', { class: 'card mic-card', 'data-param': `cab.${mic}.on`, onclick: () => set(`cab.${mic}.on`, store.on(`cab.${mic}.on`) ? 0 : 1) },
      h('i', { class: 'led' }), h('span', {}, t(name), info));
    const draw = () => {
      const { cm, pos } = place(mic);
      const on = store.on(`cab.${mic}.on`);
      g.setAttribute('transform', `translate(${micX(cm).toFixed(1)} ${micY(pos).toFixed(1)})`);
      g.classList.toggle('off', !on);
      pressed(card, on);
      text(info, on ? `${pos < 2.5 ? t('center') : pos < 7.5 ? t('between center and edge') : t('edge')}, ${Math.round(cm)} cm` : t('off'));
    };
    const move = (cm, pos) => {
      cm = Math.min(31, Math.max(1, cm));
      pos = Math.min(10, Math.max(0, pos));
      set(`cab.${mic}.distance`, cm);
      set(`cab.${mic}.position`, pos);
      return { cm, pos };
    };
    g.addEventListener('pointerdown', (e) => {
      if (e.button || !store.on(`cab.${mic}.on`)) return;
      g.setPointerCapture(e.pointerId);
      drag = { mic, ...place(mic), x: e.clientX, y: e.clientY };
      drag.from = { cm: drag.cm, pos: drag.pos };
    });
    g.addEventListener('pointermove', (e) => {
      if (drag?.mic !== mic) return;
      const scale = 1 / cone.getScreenCTM().a;
      Object.assign(drag, move(drag.from.cm + (e.clientX - drag.x) * scale / 340 * 30, drag.from.pos + (e.clientY - drag.y) * scale / 16));
      draw();
    });
    g.addEventListener('lostpointercapture', () => { drag = null; });
    g.addEventListener('keydown', (e) => {
      const d = { ArrowUp: [0, -0.25], ArrowDown: [0, 0.25], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (!d || !store.on(`cab.${mic}.on`)) return;
      e.preventDefault();
      const at = place(mic);
      move(at.cm + d[0], at.pos + d[1]);
    });
    store.watch([`cab.${mic}.on`, `cab.${mic}.position`, `cab.${mic}.distance`], draw);
    cards[mic] = card;
  }

  const slider = h('input', { type: 'range', min: 0, max: 100, 'data-param': 'cab.blend', 'aria-label': t('Balance between the two mics'), oninput: () => set('cab.blend', +slider.value) });
  const mixText = h('span');
  store.watch(['cab.blend', 'cab.dyn.on', 'cab.cond.on'], () => {
    const [d, c] = [store.on('cab.dyn.on'), store.on('cab.cond.on')];
    const b = Math.round(store.get('cab.blend'));
    slider.disabled = !(d && c);
    if (!slider.matches(':active')) slider.value = b;
    text(mixText, d && c ? `${100 - b} / ${b}` : d ? t('dyn. only') : t('cond. only'));
  });

  const list = h('div', { class: 'cabs' });
  const row = (name, note, on, pick, remove) => h('div', { class: 'cab-row' },
    h('button', { class: 'cab', 'aria-pressed': String(on), onclick: pick }, h('span', {}, name), note && h('small', {}, note)),
    remove && h('button', { class: 'cab-remove', 'aria-label': t('Remove {name}', { name }), title: t('Remove from this computer'), onclick: remove }, '×'));
  const drawList = () => {
    const m = store.get('cab.model');
    list.replaceChildren(
      ...CABS.map((name, i) => row(name, '', m === i, () => set('cab.model', i))),
      ...actions.irs().map((ir) => {
        const on = m === USER_CAB && host.ir?.sha === ir.sha;
        return row(ir.name.replace(/\.wav$/i, ''), t('your IR'), on, () => actions.useIr(ir), on ? null : () => actions.removeIr(ir));
      }),
      row(t('Load your own IR'), t('.wav file'), false, actions.addIr));
  };
  store.watch(['cab.model'], drawList);
  host.on('ir', drawList);

  const help = h('p');
  store.watch(['cab.link'], () => text(help, store.on('cab.link')
    ? t('Link on: each amp has its own cab and mics.')
    : t('Link off. If you change the amp, the cab and the mics stay as they are.')));
  const left = h('div', { class: 'cab-left' }, h('div', { class: 'cone' }, cone),
    h('div', { class: 'mic-cards' }, cards.dyn, cards.cond,
      h('label', { class: 'card blend' }, h('span', {}, h('span', {}, t('Dynamic')), mixText, h('span', {}, t('Condenser'))), slider)));
  store.watch(['cab.on'], () => left.classList.toggle('off', !store.on('cab.on')));
  return h('section', { class: 'view cab-view', 'aria-label': t('Cab') }, left,
    h('div', { class: 'cab-right' }, ui.toggle('cab.on', [t('Cab on'), t('Cab bypassed')]), list,
      h('div', { class: 'cab-help' }, help, h('p', {}, t('Drag a mic: up and down changes its position, back and forth its distance.')))));
}

// ---------- EQ ----------
export function eqView({ store, set, ui }) {
  const box = h('div', { class: 'bands' }, BANDS.map(([id, label]) => ui.fader(id, label, {
    // Chi muove una banda vuole sentirla.
    onSet: (v) => { set(id, v); if (!store.on('eq.on')) set('eq.on', 1); },
  })));
  store.watch(['eq.on'], () => box.classList.toggle('off', !store.on('eq.on')));
  return h('section', { class: 'view eq-view', 'aria-label': t('EQ') },
    h('header', {}, h('h2', {}, t('Graphic EQ')), h('button', { class: 'plain', onclick: () => BANDS.forEach(([id]) => set(id, 0)) }, t('Reset')), ui.toggle('eq.on', [t('On'), t('Off')])),
    box);
}

// ---------- Accordatore ----------
export function tunerView({ host }) {
  const note = h('div', { class: 'tuner-note' });
  const disc = h('div', { class: 'tuner-disc' });
  const hint = h('p');
  const el = h('section', { class: 'view tuner-view', 'aria-label': t('Tuner') }, note, h('div', { class: 'tuner-track' }, h('div', { class: 'tuner-goal' }), disc), hint);
  let heard = 0;
  let cents = 0;
  const draw = (hz) => {
    const now = performance.now();
    if (host.power !== 'on') {
      text(note, '–');
      text(hint, t('Turn on GuitAmp to tune.'));
      el.classList.remove('heard', 'good');
      return;
    }
    if (hz > 0) {
      const p = readPitch(hz);
      // Un filtro leggero: il disco si muove con calma, ma cambia nota subito.
      cents = note.textContent === p.note && now - heard < 500 ? cents + 0.3 * (p.cents - cents) : p.cents;
      heard = now;
      text(note, p.note);
    }
    const fresh = now - heard < 1500 && heard > 0;
    if (!heard) text(note, '–');
    const c = Math.round(cents);
    const good = fresh && Math.abs(c) <= 3;
    el.classList.toggle('heard', fresh);
    el.classList.toggle('good', good);
    disc.style.left = `${50 + Math.max(-46, Math.min(46, c))}%`;
    const muted = t('The output is muted.');
    text(hint, `${!fresh ? t('Play one string at a time.') : good ? t('In tune.')
      : t(c < 0 ? later('{n} cents flat: tighten the string.') : later('{n} cents sharp: loosen the string.'), { n: Math.abs(c) })} ${muted}`);
  };
  draw(0);
  return { el, draw };
}
