// L'app: prepara i pezzi, li mette nella pagina e passa a ognuno lo stato del motore.
import { audioPanel } from './audio-panel.js';
import { AMPS } from './catalog.js';
import { signalChain } from './chain.js';
import { DEMO } from './devices.js';
import { Store, h, pressed, text } from './dom.js';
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
const audio = { input: '', output: '', channel: 'auto', latency: 'interactive', midi: false, ...saved.audio };

const root = document.getElementById('app');
let factory;
try { factory = await host.init(); } catch (err) {
  root.replaceChildren(h('p', { class: 'loading' }, `GuitAmp non si avvia: ${err.message}. Prova a ricaricare la pagina.`));
  throw err;
}
const mine = [];
for (const t of myPresets.load()) {
  try { await host.presetValues(t); mine.push(t); } catch { /* un preset illeggibile non si mostra */ }
}

// ---------- I pezzi ----------
const store = new Store(host.params);
const status = statusLine({ host, audio });
const { notice } = status;
const run = (promise) => Promise.resolve(promise).catch((err) => notice(`Errore: ${err.message}`, true));
const set = (id, value) => run(host.call('set', id, value));
const ui = new Widgets(store, set);
/** Quello che serve a ogni pezzo dell'interfaccia. */
const app = { host, store, set, run, ui, notice, save, audio, status };

const presets = presetBox(app, factory, mine);
const irs = await userIrs(app, presets.now);
app.actions = irs.actions;
const sound = audioPanel(app);
const chain = signalChain(app, go);
const midi = midiMenu(app, sound.connectMidi);
const numbers = h('span', { class: 'numbers' });

// ---------- Intestazione ----------
const tunerButton = h('button', { class: 'tab', 'data-param': 'tuner.on', onclick: () => set('tuner.on', store.on('tuner.on') ? 0 : 1) }, 'Accorda');
// Un gate solo, per tutta la catena. Tutto a sinistra è spento, e girando la manopola si accende.
const gate = h('div', { class: 'gate' }, ui.toggle('gate.on', ['Gate', 'Gate'], 'gate-switch'), ui.knob('gate.threshold', 'Gate', {
  name: 'Soglia del gate',
  onSet: (v) => {
    set('gate.threshold', v);
    const on = v > store.param('gate.threshold').min;
    if (on !== store.on('gate.on')) set('gate.on', on ? 1 : 0);
  },
}));
store.watch(['gate.on'], () => gate.classList.toggle('off', !store.on('gate.on')));
const header = h('header', { class: 'top' }, h('div', { class: 'logo' }, 'GuitAmp'), presets.el, gate,
  h('div', { class: 'tabs' }, tunerButton, sound.audioButton, sound.powerButton));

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
host.on('lost', (why) => notice(why, true));
host.on('notice', (message) => notice(message, true));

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
    const input = audio.channel === 'auto' && audio.input !== DEMO ? `ingresso ${s.channel + 1} · ` : '';
    text(numbers, `${input}${(host.sampleRate / 1000).toLocaleString('it-IT')} kHz · ritardo circa ${Math.round(host.latency())} ms`);
  }
});

let saveTimer;
let ready = false;
function save() {
  if (!ready) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await session.save({
        ...await host.snapshot(), preset: presets.remember(),
        light: store.get('system.light'), ir: host.ir?.sha, view, audio,
      });
    } catch (err) { console.warn('Sessione non salvata:', err); }
  }, 400);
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
