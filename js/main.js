import { AmpEngine, DEFAULT_PARAMS, listDevices, canSelectOutput } from './amp.js';
import { Knob } from './knob.js';
import { AMPS, CAB_IRS } from './library.js';
import { PEDALS, PEDAL_IDS, PEDAL_DEFAULTS, pedalParam } from './pedals.js';
import {
  FACTORY_PRESETS, loadUserPresets, saveUserPreset, deleteUserPreset,
} from './presets.js';

const $ = (id) => document.getElementById(id);
const engine = new AmpEngine();
window.guitamp = engine; // utile per il debug dalla console
const STATE_KEY = 'guitamp.state';

// ---------- Stato salvato (impostazioni e dispositivi dell'ultima sessione) ----------
const saved = (() => {
  try { return JSON.parse(localStorage.getItem(STATE_KEY)) || {}; } catch { return {}; }
})();
engine.setParams({ ...DEFAULT_PARAMS, ...migrate(saved.params || {}) });

/**
 * Impostazioni salvate con versioni precedenti (ampli interno, altri modelli NAM,
 * casse sintetiche): le porta sui tre ampli attuali.
 */
function migrate(p) {
  const out = { ...p, ampModel: 'nam' };
  const wasBuiltin = p.ampModel === 'builtin' || !p.namModel;
  if (wasBuiltin || (out.namModel !== 'custom' && !AMPS.some((a) => a.nam === out.namModel))) {
    const amp = AMPS.find((a) => a.channel === out.channel) || AMPS[1];
    out.namModel = amp.nam;
    if (!String(out.cabModel).startsWith('ir:') && out.cabModel !== 'custom') out.cabModel = `ir:${amp.ir}`;
  }
  if (String(out.cabModel).startsWith('ir:') && !CAB_IRS.some((c) => `ir:${c.id}` === out.cabModel)) {
    out.cabModel = `ir:${(AMPS.find((a) => a.nam === out.namModel) || AMPS[1]).ir}`;
  }
  if (!Array.isArray(out.pedalOrder) || out.pedalOrder.length !== PEDAL_IDS.length
    || !PEDAL_IDS.every((id) => out.pedalOrder.includes(id))) {
    out.pedalOrder = [...PEDAL_IDS];
  }
  return out;
}
const CUSTOM_NAM_KEY = 'guitamp.customNam';
try {
  // L'ultimo file .nam caricato resta disponibile anche dopo aver ricaricato la pagina.
  const c = JSON.parse(localStorage.getItem(CUSTOM_NAM_KEY));
  if (c && c.text) { engine.customNam = c.text; engine.customNamName = c.name || 'modello.nam'; }
} catch { /* niente */ }
const devicePrefs = { inputId: '', outputId: '', latency: 'interactive', ...(saved.devices || {}) };

let persistTimer;
function persist() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    localStorage.setItem(STATE_KEY, JSON.stringify({ params: engine.params, devices: devicePrefs }));
  }, 300);
}

function setParam(name, value) {
  engine.set(name, value);
  persist();
}

// ---------- Manopole ----------
const fmt1 = (v) => v.toFixed(1);
const knobs = {};
const KNOBS = [
  ['ampKnobs', 'gateThreshold', { label: 'Gate', min: -100, max: -20, step: 1, format: (v) => `${v} dB` }],
  ['ampKnobs', 'inputGain', { label: 'Input', min: -12, max: 24, step: 0.5, defaultValue: 0, format: (v) => `${v > 0 ? '+' : ''}${v} dB` }],
  ['ampKnobs', 'drive', { label: 'Gain', format: fmt1 }],
  ['ampKnobs', 'bass', { label: 'Bass', format: fmt1 }],
  ['ampKnobs', 'mid', { label: 'Middle', format: fmt1 }],
  ['ampKnobs', 'treble', { label: 'Treble', format: fmt1 }],
  ['ampKnobs', 'presence', { label: 'Presence', format: fmt1 }],
  ['ampKnobs', 'master', { label: 'Master', format: fmt1 }],
  ['micKnobs', 'micPosition', { label: 'Posizione', min: 0, max: 10, step: 0.1, format: (v) => (v < 2.5 ? 'centro' : v < 7.5 ? 'metà' : 'bordo') }],
  ['micKnobs', 'micDistance', { label: 'Distanza', min: 0, max: 10, step: 0.1, format: (v) => `${Math.round(1 + v * 3)} cm` }],
  ['delayKnobs', 'delayTime', { label: 'Tempo', min: 40, max: 1500, step: 5, format: (v) => `${v} ms` }],
  ['delayKnobs', 'delayFeedback', { label: 'Feedback', min: 0, max: 90, step: 1, format: (v) => `${v}%` }],
  ['delayKnobs', 'delayMix', { label: 'Mix', min: 0, max: 100, step: 1, format: (v) => `${v}%` }],
  ['reverbKnobs', 'reverbDecay', { label: 'Decay', min: 0.3, max: 6, step: 0.1, format: (v) => `${v.toFixed(1)} s` }],
  ['reverbKnobs', 'reverbMix', { label: 'Mix', min: 0, max: 100, step: 1, format: (v) => `${v}%` }],
];
for (const [container, name, opts] of KNOBS) {
  knobs[name] = new Knob($(container), {
    defaultValue: DEFAULT_PARAMS[name],
    ...opts,
    value: engine.params[name],
    onChange: (v) => setParam(name, v),
  });
}

// ---------- Pedaliera ----------
const pedalEls = {};
for (const pedal of PEDALS) {
  const el = document.createElement('div');
  el.className = `pedal pedal-${pedal.id}`;
  el.title = pedal.hint;
  el.innerHTML = `
    <div class="pedal-head">
      <button class="pedal-move" data-dir="-1" aria-label="Sposta a sinistra">◀</button>
      <div class="pedal-title">
        <div class="pedal-name"></div>
        <div class="pedal-ref"></div>
      </div>
      <button class="pedal-move" data-dir="1" aria-label="Sposta a destra">▶</button>
    </div>
    <div class="knobs"></div>
    <button class="footswitch" aria-pressed="false"><span class="led"></span>ON / OFF</button>`;
  el.querySelector('.pedal-name').textContent = pedal.name;
  el.querySelector('.pedal-ref').textContent = `ispirato a ${pedal.ref}`;
  el.querySelector('.pedal-ref').title = pedal.ref;
  $('pedalboard').appendChild(el);
  for (const [k, label, def] of pedal.knobs) {
    const name = pedalParam(pedal.id, k);
    knobs[name] = new Knob(el.querySelector('.knobs'), {
      label, defaultValue: def, format: fmt1, value: engine.params[name],
      onChange: (v) => setParam(name, v),
    });
  }
  el.querySelector('.footswitch').addEventListener('click', () => {
    setParam(`${pedal.id}On`, !engine.params[`${pedal.id}On`]);
    syncPedals();
  });
  el.querySelectorAll('.pedal-move').forEach((b) => b.addEventListener('click', () => {
    const order = [...engine.params.pedalOrder];
    const i = order.indexOf(pedal.id);
    const j = i + Number(b.dataset.dir);
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    setParam('pedalOrder', order);
    syncPedals();
  }));
  pedalEls[pedal.id] = el;
}

function syncPedals() {
  const order = engine.params.pedalOrder;
  for (const pedal of PEDALS) {
    const el = pedalEls[pedal.id];
    const on = !!engine.params[`${pedal.id}On`];
    const pos = order.indexOf(pedal.id);
    el.style.order = String(pos);
    el.classList.toggle('off', !on);
    el.querySelector('.footswitch').setAttribute('aria-pressed', String(on));
    el.querySelector('[data-dir="-1"]').disabled = pos === 0;
    el.querySelector('[data-dir="1"]').disabled = pos === order.length - 1;
  }
}

// ---------- Interruttori, canali e cassa ----------
const TOGGLES = ['gateOn', 'bypass', 'cabOn', 'delayOn', 'reverbOn'];
for (const name of TOGGLES) $(name).addEventListener('change', (e) => setParam(name, e.target.checked));

// ---------- Ampli: tre canali, ognuno un ampli vero (NAM) con la sua cassa ----------
function selectAmp(channel) {
  if (channel === 'custom') {
    if (!engine.customNam) { $('namFile').click(); return; }
    engine.params.namModel = 'custom';
    setParam('ampModel', 'nam');
  } else {
    // Come in un plugin "a testate": cambiare ampli non cambia la cassa. Le coppie
    // consigliate sono nei preset e segnate nel menu Cassa.
    const amp = AMPS.find((a) => a.channel === channel);
    engine.params.namModel = amp.nam;
    setParam('channel', channel); // canale dell'ampli interno, di riserva
    setParam('ampModel', 'nam');
  }
  syncUI();
}

document.querySelectorAll('[data-channel]').forEach((btn) => {
  btn.addEventListener('click', () => selectAmp(btn.dataset.channel));
});

function currentChannel() {
  if (engine.params.namModel === 'custom' && engine.customNam) return 'custom';
  const amp = AMPS.find((a) => a.nam === engine.params.namModel);
  return amp ? amp.channel : engine.params.channel;
}

function syncChannelButtons() {
  const current = currentChannel();
  document.querySelectorAll('[data-channel]').forEach((b) => {
    const on = b.dataset.channel === current;
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', String(on));
  });
  const custom = $('customAmp');
  custom.hidden = !engine.customNam;
  custom.textContent = engine.customNam ? engine.customNamName.replace(/\.nam$/i, '') : '';
  custom.title = engine.customNamName;
  const amp = AMPS.find((a) => a.channel === current);
  $('ampName').textContent = current === 'custom' ? `Modello caricato: ${engine.customNamName}` : amp ? amp.name : '';
}

function syncAmpUI() {
  $('namQuality').value = engine.params.namQuality === 'light' ? 'light' : 'full';
  updateNamInfo();
}

function updateNamInfo(status = engine.namStatus) {
  const el = $('namInfo');
  let msg = '';
  let warn = false;
  if (engine.running && status === 'loading') msg = 'Caricamento dell\'ampli…';
  else if (engine.running && status === 'error') {
    msg = `Ampli non caricato (${engine.namError}): uso l'ampli di riserva.`;
    warn = true;
  } else if (engine.running && status === 'ready') {
    const sr = engine.namInfo && engine.namInfo.sampleRate;
    if (sr && engine.ctx && Math.round(engine.ctx.sampleRate) !== Math.round(sr)) {
      msg = `Gli ampli sono registrati a ${sr / 1000} kHz ma la scheda è a ${(engine.ctx.sampleRate / 1000).toFixed(1)} kHz: `
        + 'il timbro cambia un po\'. Imposta la Focusrite a 48 kHz (Configurazione MIDI Audio) e riaccendi.';
      warn = true;
    }
  }
  el.textContent = msg;
  el.classList.toggle('warn', warn);
}
engine.onNamStatus = (status) => updateNamInfo(status);

$('namQuality').addEventListener('change', (e) => setParam('namQuality', e.target.value));

$('namFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    await engine.loadNamFile(file);
    try {
      localStorage.setItem(CUSTOM_NAM_KEY, JSON.stringify({ name: file.name, text: engine.customNam }));
    } catch {
      console.warn('Modello troppo grande per essere ricordato: andrà ricaricato dopo un refresh.');
    }
    syncUI();
    persist();
  } catch (err) {
    setStatus(`Impossibile caricare il modello: ${err.message}`, true);
  }
});

$('inputChannel').addEventListener('change', (e) => setParam('inputChannel', e.target.value));

$('cabModel').addEventListener('change', (e) => {
  if (e.target.value === 'custom' && !engine.customIR) {
    $('irFile').click();
    e.target.value = engine.params.cabModel;
    return;
  }
  setParam('cabModel', e.target.value);
});
$('irFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    await engine.loadImpulseResponse(file);
    $('cabModel').value = 'custom';
    $('irName').textContent = `IR caricata: ${file.name}`;
    persist();
  } catch (err) {
    setStatus(`Impossibile leggere l'IR: ${err.message}`, true);
  }
  e.target.value = '';
});

function syncUI() {
  for (const [name, knob] of Object.entries(knobs)) knob.setValue(engine.params[name], false);
  for (const name of TOGGLES) $(name).checked = !!engine.params[name];
  if (!['auto', 'in1', 'in2'].includes(engine.params.inputChannel)) engine.params.inputChannel = 'auto';
  $('inputChannel').value = engine.params.inputChannel;
  const pairedIR = `ir:${(AMPS.find((a) => a.nam === engine.params.namModel) || AMPS[1]).ir}`;
  if (engine.params.cabModel === 'custom' && !engine.customIR) engine.params.cabModel = pairedIR;
  if (![...$('cabModel').options].some((o) => o.value === engine.params.cabModel)) engine.params.cabModel = pairedIR;
  $('cabModel').value = engine.params.cabModel;
  syncChannelButtons();
  syncAmpUI();
  syncPedals();
}

// ---------- Preset ----------
function renderPresets(selected = '') {
  const sel = $('preset');
  const user = loadUserPresets();
  sel.innerHTML = '<option value="">— scegli un preset —</option>';
  const group = (label, presets, prefix) => {
    const names = Object.keys(presets);
    if (!names.length) return;
    const og = document.createElement('optgroup');
    og.label = label;
    for (const name of names) og.appendChild(new Option(name, prefix + name));
    sel.appendChild(og);
  };
  group('Fabbrica', FACTORY_PRESETS, 'f:');
  group('I miei preset', user, 'u:');
  sel.value = selected;
  $('deletePreset').disabled = !selected.startsWith('u:');
}

$('preset').addEventListener('change', (e) => {
  const v = e.target.value;
  $('deletePreset').disabled = !v.startsWith('u:');
  if (!v) return;
  const preset = v.startsWith('f:') ? FACTORY_PRESETS[v.slice(2)] : loadUserPresets()[v.slice(2)];
  if (!preset) return;
  // Un preset senza pedali (anche quelli salvati prima della pedaliera) li spegne tutti.
  engine.setParams(migrate({ ...PEDAL_DEFAULTS, pedalOrder: engine.params.pedalOrder, ...preset }));
  syncUI();
  persist();
});

$('savePreset').addEventListener('click', () => {
  const name = prompt('Nome del preset:');
  if (!name) return;
  const { inputChannel, bypass, ...sound } = engine.params; // non fanno parte del suono
  saveUserPreset(name.trim(), sound);
  renderPresets(`u:${name.trim()}`);
});

$('deletePreset').addEventListener('click', () => {
  const v = $('preset').value;
  if (!v.startsWith('u:')) return;
  deleteUserPreset(v.slice(2));
  renderPresets();
});

// ---------- Dispositivi audio ----------
const isFocusrite = (d) => /focusrite|scarlett|clarett|vocaster/i.test(d.label);

async function refreshDevices() {
  const { inputs, outputs } = await listDevices();
  fillSelect($('inputDevice'), inputs, devicePrefs.inputId, 'Ingresso predefinito');
  fillSelect($('outputDevice'), outputs, devicePrefs.outputId, 'Uscita predefinita');
  if (!canSelectOutput()) {
    $('outputDevice').disabled = true;
    $('outputDevice').title = 'Questo browser non permette di scegliere l\'uscita: usa Chrome o Edge, oppure imposta la Focusrite come uscita di sistema.';
  }
  return { inputs, outputs };
}

function fillSelect(select, devices, current, defaultLabel) {
  select.innerHTML = '';
  select.appendChild(new Option(defaultLabel, ''));
  devices
    .filter((d) => d.deviceId && d.deviceId !== 'default')
    .forEach((d, i) => select.appendChild(new Option(d.label || `Dispositivo ${i + 1}`, d.deviceId)));
  select.value = [...select.options].some((o) => o.value === current) ? current : '';
}

async function ensurePermissionAndPickFocusrite() {
  let { inputs, outputs } = await listDevices();
  if (!inputs.some((d) => d.label)) {
    // Serve il permesso al microfono per vedere i nomi dei dispositivi.
    const tmp = await navigator.mediaDevices.getUserMedia({ audio: true });
    tmp.getTracks().forEach((t) => t.stop());
    ({ inputs, outputs } = await refreshDevices());
  }
  if (!devicePrefs.inputId) {
    const f = inputs.find((d) => isFocusrite(d) && d.deviceId !== 'default');
    if (f) devicePrefs.inputId = f.deviceId;
  }
  if (!devicePrefs.outputId && canSelectOutput()) {
    const f = outputs.find((d) => isFocusrite(d) && d.deviceId !== 'default');
    if (f) devicePrefs.outputId = f.deviceId;
  }
  await refreshDevices();
}

for (const [id, key] of [['inputDevice', 'inputId'], ['outputDevice', 'outputId'], ['latency', 'latency']]) {
  $(id).addEventListener('change', async (e) => {
    devicePrefs[key] = e.target.value;
    persist();
    if (engine.running) await powerOn();
  });
}
navigator.mediaDevices?.addEventListener?.('devicechange', () => refreshDevices().catch(() => {}));

// ---------- Accensione ----------
function setStatus(text, error = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
}

async function powerOn() {
  setStatus('Avvio in corso…');
  try {
    await ensurePermissionAndPickFocusrite();
    await engine.start(devicePrefs);
    $('power').setAttribute('aria-pressed', 'true');
    $('power').querySelector('.power-label').textContent = 'Spegni';
    updateNamInfo();
    const info = engine.info();
    const total = (info.baseLatency + info.outputLatency + info.inputLatency) * 1000;
    $('latencyInfo').textContent =
      `${(info.sampleRate / 1000).toFixed(1)} kHz · latenza stimata ≈ ${total.toFixed(1)} ms`;
    const inName = $('inputDevice').selectedOptions[0]?.textContent || '';
    setStatus(`Acceso · ${inName}${info.inputChannels < 2 ? ' (ingresso mono)' : ''}`);
    persist();
  } catch (err) {
    console.error(err);
    await engine.stop();
    powerOffUI();
    const msg = err.name === 'NotAllowedError'
      ? 'Permesso al microfono negato: consentilo dalle impostazioni del sito e riprova.'
      : `Errore: ${err.message}`;
    setStatus(msg, true);
  }
}

function powerOffUI() {
  setTimeout(() => updateNamInfo(), 0);
  $('power').setAttribute('aria-pressed', 'false');
  $('power').querySelector('.power-label').textContent = 'Accendi';
  $('latencyInfo').textContent = '–';
}

$('power').addEventListener('click', async () => {
  if (engine.running) {
    await engine.stop();
    powerOffUI();
    setStatus('Spento.');
  } else {
    await powerOn();
  }
});

// ---------- VU meter ----------
const clipHold = { in: 0, out: 0 };
let inputPeak = -Infinity;
let inputPeakAt = 0;
function drawMeters() {
  const { input, output } = engine.levels();
  updateInputHint(input);
  const pct = (db) => Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
  $('meterIn').style.width = `${pct(input)}%`;
  $('meterOut').style.width = `${pct(output)}%`;
  const now = performance.now();
  if (input > -1) clipHold.in = now + 800;
  if (output > -0.5) clipHold.out = now + 800;
  $('clipIn').classList.toggle('on', now < clipHold.in);
  $('clipOut').classList.toggle('on', now < clipHold.out);
  requestAnimationFrame(drawMeters);
}

// Suggerimento sul livello d'ingresso: tiene il picco degli ultimi 3 secondi.
function updateInputHint(db) {
  const now = performance.now();
  if (db > inputPeak || now - inputPeakAt > 3000) {
    inputPeak = db;
    inputPeakAt = now;
  }
  const el = $('inputHint');
  if (!engine.running || inputPeak < -80) {
    el.textContent = engine.running ? 'Nessun segnale: controlla cavo, tasto INST e canale d\'ingresso.' : '';
    el.classList.toggle('warn', engine.running);
    return;
  }
  const peak = `picco ingresso ${inputPeak.toFixed(0)} dBFS`;
  let msg = `${peak} · livello ok`;
  if (inputPeak < -30) msg = `${peak} · segnale debole: alza il gain sulla Focusrite`;
  else if (inputPeak > -3) msg = `${peak} · troppo forte: abbassa il gain sulla Focusrite`;
  el.textContent = msg;
  el.classList.toggle('warn', inputPeak < -30 || inputPeak > -3);
}

engine.onAutoChannel = (ch) => {
  $('inputChannel').options[0].textContent = `Automatico (Input ${ch === 'in2' ? 2 : 1})`;
};

// ---------- Init ----------
for (const ir of CAB_IRS) {
  const amp = AMPS.find((a) => a.ir === ir.id);
  const label = amp ? `${ir.name} · consigliata col ${amp.label}` : ir.name;
  $('cabModel').insertBefore(new Option(label, `ir:${ir.id}`), $('cabSynthGroup'));
}
$('latency').value = devicePrefs.latency;
syncUI();
renderPresets();
if (!navigator.mediaDevices?.getUserMedia) {
  setStatus('Questo browser non supporta l\'ingresso audio. Apri la pagina da http://localhost con Chrome.', true);
} else {
  refreshDevices().catch(() => {});
}
requestAnimationFrame(drawMeters);
