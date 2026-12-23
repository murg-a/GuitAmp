// Accensione e riquadro Opzioni: scheda, canale, latenza, qualità, MIDI, lingua.
import { DEMO } from './devices.js';
import { h, pressed, text } from './dom.js';
import { LANGUAGES, t } from './i18n.js';

/** audio sono le scelte dell'utente, da ricordare: { input, output, channel, latency, midi }. */
export function audioPanel({ host, store, set, run, save, audio, status, language, changeLanguage }) {
  const powerLabel = h('span', {}, t('Turn on'));
  const powerButton = h('button', { class: 'power', onclick: () => run(togglePower()) }, h('i', { class: 'led' }), powerLabel);
  const optionsButton = h('button', { class: 'tab' }, t('Options'));
  pressed(optionsButton, false);
  pressed(powerButton, false);

  const field = (label, el) => h('label', { class: 'field' }, label, el);
  const select = (options, value, onchange) => {
    const el = h('select', {}, options.map(([v, label]) => new Option(label, v)));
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
  const channels = select([['auto', t('Automatic')], ['0', t('Input {n}', { n: 1 })], ['1', t('Input {n}', { n: 2 })]], audio.channel, async (v) => {
    audio.channel = v;
    if (host.power === 'on') await host.call('setInput', channel());
    save();
  });
  const channel = () => (audio.channel === 'auto' ? 'auto' : +audio.channel);
  const latency = select([['min', t('Lowest')], ['interactive', t('Balanced')], ['safe', t('Safe, if you hear crackles')]], audio.latency, (v) => restart({ latency: v }));
  const quality = select([['0', t('Full')], ['1', t('Light, for slow computers')]], '0', (v) => set('system.light', +v));
  store.watch(['system.light'], () => { quality.value = String(store.get('system.light')); });
  const midiButton = h('button', { class: 'plain', onclick: () => run(connectMidi()) }, t('Connect'));
  const languages = select(Object.entries(LANGUAGES).map(([code, l]) => [code, l.name]), language, changeLanguage);
  const panel = h('div', { class: 'menu audio-panel', popover: 'auto', 'aria-label': t('Options') },
    field(t('Input'), inputs), field(t('Channel'), channels), field(t('Output'), outputs), field(t('Latency'), latency), field(t('Amp quality'), quality),
    h('div', { class: 'field' }, 'MIDI', midiButton), field(t('Language'), languages),
    h('p', {}, t('To control something from your pedalboard, right-click a knob or a switch and choose "Assign MIDI".')));
  // Il legame col pulsante lo fa il browser: così il secondo clic chiude, invece di chiudere e riaprire.
  optionsButton.popoverTargetElement = panel;
  panel.addEventListener('beforetoggle', (e) => {
    const open = e.newState === 'open';
    pressed(optionsButton, open);
    if (!open) return;
    const r = optionsButton.parentElement.getBoundingClientRect();
    const width = Math.min(560, innerWidth - 16);
    const top = Math.max(8, r.bottom + 8);
    Object.assign(panel.style, { width: `${width}px`, top: `${top}px`, left: `${Math.max(8, r.right - width)}px`, maxHeight: `${innerHeight - top - 8}px` });
  });

  async function drawDevices() {
    const found = await host.devices();
    const fill = (el, first, devices, value) => {
      el.replaceChildren(...first.map(([v, label]) => new Option(label, v)), ...devices.map((d, i) => new Option(d.label || t('Device {n}', { n: i + 1 }), d.deviceId)));
      el.value = value;
      if (el.selectedIndex < 0) el.selectedIndex = 0;
    };
    fill(inputs, [['', t('Choose automatically')], [DEMO, t('Recorded guitar, to try it out')]], found.inputs, audio.input);
    fill(outputs, [['', t('System default')]], found.outputs, audio.output);
    outputs.disabled = !host.canPickOutput;
    outputs.title = host.canPickOutput ? '' : t('This browser uses the system output. With Chrome or Edge you can choose it.');
  }
  async function connectMidi() {
    await host.connectMidi();
    audio.midi = true;
    save();
  }
  host.on('midi', (names) => {
    text(midiButton, names.length ? names.join(', ') : t('No controller'));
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
    text(powerLabel, { off: t('Turn on'), starting: t('Starting…'), on: t('On') }[power]);
    powerButton.title = power === 'on' ? t('Turn off') : '';
  });

  host.on('devices', () => run(drawDevices()));
  return { optionsButton, powerButton, panel, drawDevices, connectMidi };
}
