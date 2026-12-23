import { AMPS, CABS, DRIVES, EFFECTS, PEDALS, USER_CAB } from './catalog.js';
import { Store, h, pressed, svg, text } from './dom.js';
import { DEMO } from './devices.js';
import { Host, irLibrary, myPresets, session, sha256 } from './platform.js';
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
let mine = [];
for (const t of myPresets.load()) if (await readable(t)) mine.push(t);
let irs = await irLibrary.list().catch(() => []);

const store = new Store(host.params);
const run = (promise) => Promise.resolve(promise).catch((err) => notice(`Errore: ${err.message}`, true));
const set = (id, value) => run(host.call('set', id, value));
const ui = new Widgets(store, set);

async function readable(text_) {
  try { await host.presetValues(text_); return true; } catch { return false; }
}

// ---------- Avvisi ----------
const status = h('span', { role: 'status' });
const numbers = h('span', { class: 'numbers' });
let noticeUntil = 0;
function notice(message, warn = false) {
  text(status, message);
  status.classList.toggle('warn', warn);
  noticeUntil = performance.now() + 6000;
}
/** Cosa dire quando non c'è un avviso: lo stato, o cosa non va nel segnale. */
let loudest = 0;
let loudestAt = 0;
let limitedAt = -Infinity;
function idleNotice(s) {
  const now = performance.now();
  if (s && (s.input > loudest || now - loudestAt > 4000)) { loudest = s.input; loudestAt = now; }
  if (s && 20 * Math.log10(Math.max(s.left, s.right) + 1e-9) > LIMIT) limitedAt = now;
  if (now < noticeUntil) return;
  const db = 20 * Math.log10(loudest + 1e-9);
  let message = 'Collega la chitarra, metti le cuffie e premi Accendi.';
  let warn = false;
  if (host.power === 'starting') message = 'Accendo…';
  else if (host.power === 'on') {
    warn = true;
    if (audio.input === DEMO) { message = 'Suona la chitarra registrata. Per la tua, apri Audio e scegli l\'ingresso.'; warn = false; }
    else if (db < -80) message = 'Non arriva segnale: controlla il cavo, il tasto INST della scheda e il canale in Audio.';
    else if (db > -1) message = 'Segnale troppo forte: abbassa il gain sulla scheda audio.';
    else if (now - limitedAt < 3000) message = 'Volume al massimo: abbassa Output, Master o Level dei pedali.';
    else if (host.usingBuiltIn) message = 'Stai usando il microfono del computer: metti le cuffie, o può fischiare.';
    else { message = 'Acceso.'; warn = false; }
  }
  text(status, message);
  status.classList.toggle('warn', warn);
}

// ---------- Preset ----------
const presetName = h('span', { class: 'preset-name' });
const presetNote = h('small');
let current = -1; // posizione nell'elenco: prima quelli di fabbrica, poi i propri
let base = null; // valori del preset scelto, per capire se il suono è stato toccato
const list = () => [...factory, ...mine];
const nameOf = (text_) => JSON.parse(text_).name || 'Senza nome';

function showPreset() {
  text(presetName, current < 0 ? 'Scegli un preset' : nameOf(list()[current]));
  const touched = base && host.params.some((p, i) => p.preset && Math.abs(base[i] - store.values[i]) > 1e-3 * (p.max - p.min));
  text(presetNote, touched ? 'modificato' : '');
}
const selectPreset = (i) => run(host.call('selectPreset', i));
const stepPreset = (d) => selectPreset(current < 0 ? 0 : (current + d + list().length) % list().length);

async function changeMine(next, select) {
  await myPresets.save(next); // se lo spazio è finito l'errore arriva qui, prima di toccare l'elenco
  mine = next;
  await host.setPresets(list());
  if (select >= 0) await host.call('selectPreset', select);
}

/** Aggiunge un preset ai propri; con lo stesso nome lo sostituisce. */
async function keepPreset(text_) {
  const name = nameOf(text_);
  const at = mine.findIndex((t) => nameOf(t) === name);
  const next = at < 0 ? [...mine, text_] : mine.with(at, text_);
  await changeMine(next, factory.length + (at < 0 ? mine.length : at));
}

const saveName = h('input', { type: 'text', required: true, maxlength: 60, autocomplete: 'off', 'aria-label': 'Nome del preset', oninput: () => labelSave() });
const saveButton = h('button', { class: 'strong', value: 'ok' });
const labelSave = () => text(saveButton, mine.some((t) => nameOf(t) === saveName.value.trim()) ? 'Sostituisci' : 'Salva');
const saveDialog = h('dialog', {}, h('form', { method: 'dialog' }, h('h2', {}, 'Salva preset'), saveName,
  h('div', { class: 'buttons' }, h('button', { class: 'plain', type: 'button', onclick: () => saveDialog.close('') }, 'Annulla'), saveButton)));
saveDialog.onclose = () => {
  const name = saveName.value.trim();
  if (saveDialog.returnValue !== 'ok' || !name) return;
  run((async () => {
    await keepPreset(await host.call('savePreset', name));
    notice(`Preset salvato: ${name}`);
  })());
};
function askSave() {
  const name = current < 0 ? '' : nameOf(list()[current]);
  saveName.value = current >= factory.length ? name : name && `${name} (mio)`;
  labelSave();
  saveDialog.returnValue = '';
  saveDialog.showModal();
  saveName.select();
}

const menu = h('div', { class: 'menu presets-menu', popover: 'auto' });
function drawMenu() {
  const item = (text_, i) => h('div', { class: 'menu-row' },
    h('button', { class: 'menu-item', 'aria-pressed': String(i === current), onclick: () => { menu.hidePopover(); selectPreset(i); } }, h('small', {}, i + 1), nameOf(text_)),
    i >= factory.length && removeButton(text_, i));
  menu.replaceChildren(
    h('h3', {}, 'Di fabbrica'), ...factory.map(item),
    ...(mine.length ? [h('h3', {}, 'I tuoi'), ...mine.map((t, i) => item(t, factory.length + i))] : []),
    h('div', { class: 'buttons' },
      h('button', { class: 'plain', onclick: () => run(importPreset()) }, 'Apri un file'),
      h('button', { class: 'plain', onclick: () => run(exportPreset()) }, 'Esporta')));
}
function removeButton(text_, i) {
  const b = h('button', { class: 'menu-remove', 'aria-label': `Elimina ${nameOf(text_)}` }, '×');
  b.onclick = () => {
    if (!b.classList.contains('sure')) {
      b.classList.add('sure');
      text(b, 'Elimina');
      return;
    }
    const left = mine.filter((t) => t !== text_);
    // Il suono resta com'è: sparisce solo dall'elenco.
    run((async () => {
      const { sound } = await host.snapshot();
      await changeMine(left, current === i ? -1 : current > i ? current - 1 : current);
      await host.call('loadPreset', sound);
      drawMenu();
    })());
  };
  return b;
}
async function importPreset() {
  const file = await host.openFile('.guitamp,application/json');
  if (!file) return;
  menu.hidePopover();
  const content = await file.text();
  await host.presetValues(content); // se il file non va bene si ferma qui
  await keepPreset(content);
  notice(`Preset aperto: ${nameOf(content)}`);
}
async function exportPreset() {
  const name = current < 0 ? 'GuitAmp' : nameOf(list()[current]);
  host.saveFile(`${name.replace(/[\\/:*?"<>|]/g, '-')}.guitamp`, await host.call('savePreset', name));
}
/** Apre un menu sotto (o accanto a) un punto, senza uscire dalla finestra. */
function popAt(el, x, y) {
  el.showPopover();
  const r = el.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(x, innerWidth - r.width - 8))}px`;
  el.style.top = `${Math.max(8, Math.min(y, innerHeight - r.height - 8))}px`;
}

// ---------- IR dell'utente ----------
const actions = {
  irs: () => irs,
  useIr: (ir) => run(host.ir?.sha === ir.sha ? set('cab.model', USER_CAB) : host.loadIr(ir)),
  addIr: () => run((async () => {
    const file = await host.openFile('.wav,audio/wav');
    if (!file) return;
    const bytes = await file.arrayBuffer();
    const ir = { sha: await sha256(bytes), name: file.name, bytes };
    irs = [...irs.filter((i) => i.sha !== ir.sha), ir];
    try { await host.loadIr(ir); } catch (err) {
      irs = irs.filter((i) => i !== ir);
      throw err;
    }
    await irLibrary.put(ir).catch(() => notice('La IR suona, ma non riesco a salvarla: andrà ricaricata.', true));
  })()),
  removeIr: (ir) => run((async () => {
    await irLibrary.remove(ir.sha);
    irs = irs.filter((i) => i !== ir);
    host._emit('ir');
  })()),
};
let missing = '';
function findIr(sha) {
  if (sha === missing) return;
  missing = sha;
  if (!sha) return;
  const ir = irs.find((i) => i.sha === sha);
  if (ir) run(host.loadIr(ir, false));
  else {
    const name = current < 0 ? '' : JSON.parse(list()[current]).files?.ir?.name;
    notice(`Questo preset usa una IR che non è su questo computer${name ? ` (${name})` : ''}: suona la cassa abbinata all'ampli.`, true);
  }
}

// ---------- Intestazione ----------
const powerLabel = h('span', {}, 'Accendi');
const powerButton = h('button', { class: 'power', onclick: () => run(togglePower()) }, h('i', { class: 'led' }), powerLabel);
const tunerButton = h('button', { class: 'tab', 'data-param': 'tuner.on', onclick: () => set('tuner.on', store.on('tuner.on') ? 0 : 1) }, 'Accorda');
const audioButton = h('button', { class: 'tab' }, 'Audio');
pressed(audioButton, false);
const presetButton = h('button', { class: 'preset', 'aria-haspopup': 'true', title: 'Tutti i preset', onclick: () => {
  drawMenu();
  const r = presetButton.getBoundingClientRect();
  popAt(menu, r.left + r.width / 2 - 170, r.bottom + 6);
} }, presetName, presetNote);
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
const header = h('header', { class: 'top' }, h('div', { class: 'logo' }, 'GuitAmp'),
  h('div', { class: 'preset-box' },
    h('button', { class: 'arrow', 'aria-label': 'Preset precedente', onclick: () => stepPreset(-1) }, '‹'), presetButton,
    h('button', { class: 'arrow', 'aria-label': 'Preset successivo', onclick: () => stepPreset(1) }, '›'),
    h('button', { class: 'save', onclick: askSave }, 'Salva')),
  gate, h('div', { class: 'tabs' }, tunerButton, audioButton, powerButton));

// ---------- Pannello audio ----------
const field = (label, el) => h('label', { class: 'field' }, label, el);
const select = (options, value, onchange) => {
  const el = h('select', {}, options.map(([v, t]) => new Option(t, v)));
  el.value = value;
  el.onchange = () => run(onchange(el.value));
  return el;
};
const restart = async (change) => {
  Object.assign(audio, change);
  if (host.power === 'on') await powerOn();
  save();
};
const inputs = select([], '', (v) => restart({ input: v }));
const outputs = select([], '', (v) => restart({ output: v }));
const channels = select([['auto', 'Automatico'], ['0', 'Ingresso 1'], ['1', 'Ingresso 2']], audio.channel, async (v) => {
  audio.channel = v;
  if (host.power === 'on') await host.call('setInput', channel());
  save();
});
const channel = () => (audio.channel === 'auto' ? 'auto' : +audio.channel);
const latency = select([['min', 'Minima'], ['interactive', 'Interattiva'], ['safe', 'Sicura, se senti crepitii']], audio.latency, (v) => restart({ latency: v }));
const quality = select([['0', 'Completa'], ['1', 'Leggera, per computer lenti']], '0', (v) => set('system.light', +v));
store.watch(['system.light'], () => { quality.value = String(store.get('system.light')); });
const midiButton = h('button', { class: 'plain', onclick: () => run(connectMidi()) }, 'Collega');
const panel = h('div', { class: 'menu audio-panel', popover: 'auto', 'aria-label': 'Audio' },
  field('Ingresso', inputs), field('Canale', channels), field('Uscita', outputs), field('Latenza', latency), field('Qualità degli ampli', quality),
  h('div', { class: 'field' }, 'MIDI', midiButton),
  h('p', {}, 'Per comandare qualcosa dalla pedaliera, clic destro su una manopola o un interruttore e scegli "Assegna MIDI".'));
// Il legame col pulsante lo fa il browser: così il secondo clic chiude, invece di chiudere e riaprire.
audioButton.popoverTargetElement = panel;
panel.addEventListener('beforetoggle', (e) => {
  const open = e.newState === 'open';
  pressed(audioButton, open);
  if (!open) return;
  const r = audioButton.parentElement.getBoundingClientRect();
  const width = Math.min(560, innerWidth - 16);
  const top = Math.max(8, r.bottom + 8);
  Object.assign(panel.style, { width: `${width}px`, top: `${top}px`, left: `${Math.max(8, r.right - width)}px`, maxHeight: `${innerHeight - top - 8}px` });
});

async function drawDevices() {
  const found = await host.devices();
  const fill = (el, first, devices, value) => {
    el.replaceChildren(...first.map(([v, t]) => new Option(t, v)), ...devices.map((d, i) => new Option(d.label || `Dispositivo ${i + 1}`, d.deviceId)));
    el.value = value;
    if (el.selectedIndex < 0) el.selectedIndex = 0;
  };
  fill(inputs, [['', 'Scelta automatica'], [DEMO, 'Chitarra registrata, per provare']], found.inputs, audio.input);
  fill(outputs, [['', 'Predefinita del sistema']], found.outputs, audio.output);
  outputs.disabled = !host.canPickOutput;
  outputs.title = host.canPickOutput ? '' : 'Questo browser usa l\'uscita di sistema. Con Chrome o Edge si può scegliere.';
}
async function connectMidi() {
  await host.connectMidi();
  audio.midi = true;
  save();
}
host.on('midi', (names) => {
  text(midiButton, names.length ? names.join(', ') : 'Nessun controller');
  midiButton.classList.toggle('live', names.length > 0);
});

// ---------- Accensione ----------
async function powerOn() {
  noticeUntil = 0;
  loudest = 0;
  loudestAt = performance.now();
  try {
    const used = await host.powerOn({ ...audio, channel: channel() });
    if (used) Object.assign(audio, used);
  } finally { drawDevices(); }
  save();
}
const togglePower = () => (host.power === 'on' ? host.powerOff() : powerOn());
host.on('power', (power) => {
  document.body.dataset.power = power;
  pressed(powerButton, power === 'on');
  powerButton.disabled = power === 'starting';
  text(powerLabel, { off: 'Accendi', starting: 'Avvio…', on: 'Acceso' }[power]);
  powerButton.title = power === 'on' ? 'Spegni' : '';
  if (power !== 'on') { text(numbers, ''); levels.input.set(0, true); levels.output.set(0, true); }
  tuner.draw(0);
  idleNotice();
});
host.on('lost', (why) => notice(why, true));
host.on('notice', (message) => notice(message, true));

// ---------- Catena ----------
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
// La protezione finale del motore tiene l'uscita a -1 dBFS: qui sta già lavorando.
const LIMIT = -1.2;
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
const CHAIN_WIDTH = 1190; // come min-width di .chain-in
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

// ---------- Schermate ----------
const app = { store, set, ui, host, actions };
const tuner = tunerView(app);
const views = { pitch: pitchView(app), drives: drivesView(app), amp: ampView(app), cab: cabView(app), eq: eqView(app), effects: effectsView(app) };
let view = views[saved.view] ? saved.view : 'amp';
function draw() {
  const tuning = store.on('tuner.on');
  for (const [k, el] of Object.entries(views)) el.hidden = tuning || k !== view;
  tuner.el.hidden = !tuning;
  pressed(tunerButton, tuning);
  for (const s of SECTIONS) s.button.toggleAttribute('aria-current', !tuning && s.view === view);
}
function go(next) {
  view = next;
  if (store.on('tuner.on')) set('tuner.on', 0);
  draw();
  save();
}
store.watch(['tuner.on'], draw);
store.watch(['amp.model'], () => { document.body.dataset.amp = AMPS[store.get('amp.model')].id; });

// ---------- MIDI: clic destro su un comando ----------
const context = h('div', { class: 'menu', popover: 'auto' });
let learning = '';
document.addEventListener('contextmenu', (e) => {
  const el = e.target.closest('[data-param]');
  if (!el) return;
  e.preventDefault();
  run((async () => {
    const id = el.dataset.param;
    const settings = JSON.parse(await host.call('saveSettings'));
    const now = settings.midi.find((b) => b.target === id);
    const item = (label, fn) => h('button', { class: 'menu-item', onclick: () => { context.hidePopover(); run(fn()); } }, label);
    context.replaceChildren(
      h('h3', {}, now ? `MIDI: CC ${now.cc}${now.channel >= 0 ? `, canale ${now.channel + 1}` : ''}` : 'MIDI: non assegnato'),
      item('Assegna MIDI', async () => {
        if (!host.midiConnected) await connectMidi();
        await host.call('learn', id);
      }),
      ...(now ? [item('Togli MIDI', async () => {
        settings.midi = settings.midi.filter((b) => b.target !== id);
        await host.call('loadSettings', JSON.stringify(settings));
        save();
      })] : []),
      ...(el.reset ? [item('Valore iniziale', async () => el.reset())] : []));
    const r = el.getBoundingClientRect();
    popAt(context, e.clientX || r.left, e.clientY || r.bottom);
  })());
});
const learnBar = h('div', { class: 'learn', hidden: true }, h('span', {}, 'Muovi una manopola o premi un interruttore sul controller…'),
  h('button', { class: 'plain', onclick: () => run(host.call('learn', '')) }, 'Annulla'));
function showLearning(id) {
  if (id === learning) return;
  for (const el of document.querySelectorAll('.learning')) el.classList.remove('learning');
  if (id) document.querySelector(`[data-param="${id}"]`)?.classList.add('learning');
  learnBar.hidden = !id;
  learning = id;
  if (!id) save();
}

// ---------- Stato dal motore ----------
async function readBase(i) {
  const values = await host.presetValues(list()[i]);
  if (i !== current) return; // nel frattempo ne è stato scelto un altro
  base = values;
  showPreset();
}
let lastNumbers = 0;
host.on('state', (s) => {
  const moved = s.preset !== current;
  if (moved) {
    current = s.preset;
    base = null;
    if (current >= 0) run(readBase(current));
  }
  const changed = store.update(s.values);
  if (changed || moved) { showPreset(); save(); }
  showLearning(s.learning);
  findIr(s.missingIr);
  if (host.power !== 'on') return;
  levels.input.set(s.input);
  // Una barra per volta: insieme, senza scheda video, si ridisegnerebbe anche tutta la catena in mezzo.
  setTimeout(() => host.power === 'on' && levels.output.set(Math.max(s.left, s.right)), 16);
  if (store.on('tuner.on')) tuner.draw(s.tunerHz);
  idleNotice(s);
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
        ...await host.snapshot(), preset: current < 0 ? null : { mine: current >= factory.length, name: nameOf(list()[current]) },
        light: store.get('system.light'), ir: host.ir?.sha, view, audio,
      });
    } catch (err) { console.warn('Sessione non salvata:', err); }
  }, 400);
}

// ---------- Avvio ----------
root.replaceChildren(header, chain, h('main', {}, Object.values(views), tuner.el), h('footer', {}, status, numbers), learnBar, panel, menu, context, saveDialog);
document.body.dataset.power = 'off';
pressed(powerButton, false);
draw();

host.list = list();
const lastIr = irs.find((i) => i.sha === saved.ir);
if (lastIr) await run(host.loadIr(lastIr, false));
const find = (p) => (p.mine ? mine.findIndex((t) => nameOf(t) === p.name) + factory.length : factory.findIndex((t) => nameOf(t) === p.name));
const at = saved.preset ? find(saved.preset) : -1;
await host.restore({
  sound: saved.sound, settings: saved.settings, light: saved.light,
  preset: saved.sound ? (saved.preset?.mine && at < factory.length ? -1 : at) : 0, // al primo avvio il preset Default
});
showPreset();
idleNotice();
ready = true;

run(drawDevices());
host.on('devices', () => run(drawDevices()));
if (audio.midi && await host.midiAllowed()) run(host.connectMidi());
setInterval(() => { if (host.power !== 'on') idleNotice(); }, 1000);
