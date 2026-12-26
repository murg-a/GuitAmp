// L'app: prepara i pezzi, li mette nella pagina e passa a ognuno lo stato del motore.
import { audioPanel } from './audio-panel.js';
import { AMPS } from './catalog.js';
import { signalChain } from './chain.js';
import { DEMO } from './devices.js';
import { Store, h, pressed, svg, text } from './dom.js';
import { number, t, tError, useLanguage } from './i18n.js';
import { midiMenu } from './midi-menu.js';
import { Host, myPresets, session } from './platform.js';
import { presetBox } from './presets.js';
import { statusLine } from './status.js';
import { userIrs } from './user-irs.js';
import { ampView, cabView, drivesView, effectsView, eqView, pitchView, tunerView } from './views.js';
import { Widgets } from './widgets.js';

const host = new Host();
window.guitamp = host; // per il debug dalla console
const saved = session.load();
let language = useLanguage(saved.language);
document.documentElement.lang = language;
const audio = { input: '', output: '', channel: 'auto', latency: 'interactive', midi: false, ...saved.audio };

const root = document.getElementById('app');
let factory;
try { factory = await host.init(); } catch (err) {
  root.replaceChildren(h('p', { class: 'loading' }, t('TALE cannot start: {message}. Try reloading the page.', { message: tError(err.message) })));
  throw err;
}
const mine = [];
for (const p of myPresets.load()) {
  try { await host.presetValues(p); mine.push(p); } catch { /* un preset illeggibile non si mostra */ }
}

// ---------- I pezzi ----------
const store = new Store(host.params);
const status = statusLine({ host, audio });
const { notice } = status;
const run = (promise) => Promise.resolve(promise).catch((err) => notice(t('Error: {message}', { message: tError(err.message) }), true));
const set = (id, value) => run(host.call('set', id, value));
const ui = new Widgets(store, set);
/** Quello che serve a ogni pezzo dell'interfaccia. */
const app = { host, store, set, run, ui, notice, save, audio, status, language, changeLanguage };

const presets = presetBox(app, factory, mine);
const irs = await userIrs(app, presets.now);
app.actions = irs.actions;
const sound = audioPanel(app);
const chain = signalChain(app, go);
const midi = midiMenu(app, sound.connectMidi);
const numbers = h('span', { class: 'numbers' });

// ---------- Intestazione ----------
const tunerButton = h('button', { class: 'tab', 'data-param': 'tuner.on', onclick: () => set('tuner.on', store.on('tuner.on') ? 0 : 1) }, t('Tuner'));
// Un gate solo, per tutta la catena. Tutto a sinistra è spento, e girando la manopola si accende.
const gate = h('div', { class: 'gate' }, ui.toggle('gate.on', [t('Gate'), t('Gate')], 'gate-switch'), ui.knob('gate.threshold', t('Gate'), {
  name: t('Gate threshold'),
  onSet: (v) => {
    set('gate.threshold', v);
    const on = v > store.param('gate.threshold').min;
    if (on !== store.on('gate.on')) set('gate.on', on ? 1 : 0);
  },
}));
gate.querySelector('.knob-value').dataset.off = t('off');
store.watch(['gate.on'], () => gate.classList.toggle('off', !store.on('gate.on')));
const logo = svg(`<svg viewBox="0 0 100 100" aria-hidden="true">
  <mask id="logo-cut"><path d="M0 0H100V100H0Z" fill="#fff"/><path d="M50 44V-10" transform="rotate(45 50 50)" stroke="#000" stroke-width="27"/></mask>
  <g mask="url(#logo-cut)" fill="none" stroke="currentColor" stroke-width="8"><circle cx="50" cy="50" r="14"/><circle cx="50" cy="50" r="29"/><circle cx="50" cy="50" r="44"/></g>
  <path d="M50 40V2" transform="rotate(45 50 50)" stroke="#ff6a4d" stroke-width="13"/></svg>`);
const header = h('header', { class: 'top' }, h('div', { class: 'logo' }, logo, 'TALE'), presets.el, gate,
  h('div', { class: 'tabs' }, tunerButton, sound.optionsButton, sound.powerButton));

// ---------- Schermate ----------
const tuner = tunerView(app);
const views = { pitch: pitchView(app), drives: drivesView(app), amp: ampView(app), cab: cabView(app), eq: eqView(app), effects: effectsView(app) };
let view = views[saved.view] ? saved.view : 'amp';
function draw() {
  const tuning = store.on('tuner.on');
  for (const [k, el] of Object.entries(views)) el.hidden = tuning || k !== view;
  tuner.el.hidden = !tuning;
  pressed(tunerButton, tuning);
  chain.mark(tuning ? null : view);
}
function go(next) {
  view = next;
  if (store.on('tuner.on')) set('tuner.on', 0);
  draw();
  save();
}
store.watch(['tuner.on'], draw);
store.watch(['amp.model'], () => { document.body.dataset.amp = AMPS[store.get('amp.model')].id; });

// ---------- Stato dal motore ----------
host.on('power', (power) => {
  document.body.dataset.power = power;
  if (power !== 'on') {
    text(numbers, '');
    chain.levels.input.set(0, true);
    chain.levels.output.set(0, true);
  }
  tuner.draw(0);
  status.idle();
});
host.on('lost', (why) => notice(tError(why), true));
host.on('notice', (message) => notice(tError(message), true));

let lastNumbers = 0;
host.on('state', (s) => {
  const moved = presets.follow(s.preset);
  const changed = store.update(s.values);
  if (changed || moved) { presets.draw(); save(); }
  midi.showLearning(s.learning);
  irs.find(s.missingIr);
  if (host.power !== 'on') return;
  chain.levels.input.set(s.input);
  // Una barra per volta: insieme, senza scheda video, si ridisegnerebbe anche tutta la catena in mezzo.
  setTimeout(() => host.power === 'on' && chain.levels.output.set(Math.max(s.left, s.right)), 16);
  if (store.on('tuner.on')) tuner.draw(s.tunerHz);
  status.idle(s);
  const now = performance.now();
  if (now - lastNumbers > 1000) {
    lastNumbers = now;
    const input = audio.channel === 'auto' && audio.input !== DEMO ? `${t('input {n}', { n: s.channel + 1 })} · ` : '';
    text(numbers, input + t('{rate} kHz · latency about {ms} ms', { rate: number(host.sampleRate / 1000), ms: Math.round(host.latency()) }));
  }
});

let saveTimer;
let ready = false;
function save() {
  if (!ready) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
}
async function saveNow() {
  try {
    await session.save({
      ...await host.snapshot(), preset: presets.remember(),
      light: store.get('system.light'), ir: host.ir?.sha, view, audio, language,
    });
  } catch (err) { console.warn('Sessione non salvata:', err); }
}
/** I testi si scrivono una volta sola, all'avvio: per cambiare lingua si riapre la pagina, con lo stesso suono. */
async function changeLanguage(code) {
  language = code;
  await saveNow();
  await host.powerOff();
  location.reload();
}

// ---------- Avvio ----------
root.replaceChildren(header, chain.el, h('main', {}, Object.values(views), tuner.el), h('footer', {}, status.el, numbers),
  midi.learnBar, sound.panel, presets.menu, midi.context, presets.saveDialog);
document.body.dataset.power = 'off';
draw();

host.list = presets.list();
await irs.restore(saved.ir);
await host.restore({
  sound: saved.sound, settings: saved.settings, light: saved.light,
  preset: saved.sound ? presets.find(saved.preset) : 0, // al primo avvio il preset Default
});
presets.draw();
status.idle();
ready = true;

run(sound.drawDevices());
if (audio.midi && await host.midiAllowed()) run(host.connectMidi());
setInterval(() => { if (host.power !== 'on') status.idle(); }, 1000);
