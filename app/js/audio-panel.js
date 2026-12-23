// Accensione e riquadro Audio: scheda, canale, latenza, qualità, MIDI.
import { DEMO } from './devices.js';
import { h, pressed, text } from './dom.js';

/** audio sono le scelte dell'utente, da ricordare: { input, output, channel, latency, midi }. */
export function audioPanel({ host, store, set, run, save, audio, status }) {
  const powerLabel = h('span', {}, 'Accendi');
  const powerButton = h('button', { class: 'power', onclick: () => run(togglePower()) }, h('i', { class: 'led' }), powerLabel);
  const audioButton = h('button', { class: 'tab' }, 'Audio');
  pressed(audioButton, false);
  pressed(powerButton, false);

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
    status.reset();
    try {
      const used = await host.powerOn({ ...audio, channel: channel() });
      if (used) Object.assign(audio, used);
    } finally { drawDevices(); }
    save();
  }
  const togglePower = () => (host.power === 'on' ? host.powerOff() : powerOn());
  host.on('power', (power) => {
    pressed(powerButton, power === 'on');
    powerButton.disabled = power === 'starting';
    text(powerLabel, { off: 'Accendi', starting: 'Avvio…', on: 'Acceso' }[power]);
    powerButton.title = power === 'on' ? 'Spegni' : '';
  });

  host.on('devices', () => run(drawDevices()));
  return { audioButton, powerButton, panel, drawDevices, connectMidi };
}
