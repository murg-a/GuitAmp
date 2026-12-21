import { AmpEngine, DEFAULT_PARAMS, listDevices, canSelectOutput } from './amp.js';
import { Knob } from './knob.js';
import { NAM_MODELS, CAB_IRS } from './library.js';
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
engine.setParams({ ...DEFAULT_PARAMS, ...(saved.params || {}) });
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

// ---------- Interruttori, canali e cassa ----------
const TOGGLES = ['gateOn', 'bypass', 'cabOn', 'delayOn', 'reverbOn'];
for (const name of TOGGLES) $(name).addEventListener('change', (e) => setParam(name, e.target.checked));

document.querySelectorAll('[data-channel]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setParam('channel', btn.dataset.channel);
    syncChannelButtons();
  });
});
function syncChannelButtons() {
  document.querySelectorAll('[data-channel]').forEach((b) => {
    const on = b.dataset.channel === engine.params.channel;
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', String(on));
  });
}

// ---------- Ampli: interno o modello NAM ----------
function renderAmpSelect() {
  const sel = $('ampSelect');
  sel.innerHTML = '';
  sel.appendChild(new Option('GuitAmp (interno: Clean / Crunch / Lead)', 'builtin'));
  const og = document.createElement('optgroup');
  og.label = 'Modelli NAM (ampli reali)';
  for (const m of NAM_MODELS) og.appendChild(new Option(`NAM · ${m.name}`, `nam:${m.id}`));
  if (engine.customNam) og.appendChild(new Option(`NAM · ${engine.customNamName}`, 'nam:custom'));
  sel.appendChild(og);
  sel.appendChild(new Option('Carica file .nam…', 'load'));
}

function ampSelectValue() {
  const p = engine.params;
  if (p.ampModel !== 'nam') return 'builtin';
  if (p.namModel === 'custom') return engine.customNam ? 'nam:custom' : `nam:${NAM_MODELS[0].id}`;
  return NAM_MODELS.some((m) => m.id === p.namModel) ? `nam:${p.namModel}` : `nam:${NAM_MODELS[0].id}`;
}

function syncAmpUI() {
  const nam = engine.params.ampModel === 'nam';
  $('ampSelect').value = ampSelectValue();
  $('namQuality').value = engine.params.namQuality === 'light' ? 'light' : 'full';
  document.querySelector('.panel.amp').classList.toggle('nam-mode', nam);
  updateNamInfo();
}

function updateNamInfo(status = engine.namStatus) {
  const el = $('namInfo');
  let msg = '';
  let warn = false;
  if (engine.params.ampModel === 'nam') {
    if (!engine.running) msg = 'Modello NAM: si carica quando accendi.';
    else if (status === 'loading') msg = 'Caricamento del modello NAM…';
    else if (status === 'error') { msg = `Modello NAM non caricato (${engine.namError}): uso l'ampli interno.`; warn = true; }
    else if (status === 'ready') {
      msg = 'Modello NAM attivo. Il Gain decide quanto spingi l\'ampli; i toni agiscono dopo il modello.';
      const sr = engine.namInfo && engine.namInfo.sampleRate;
      if (sr && engine.ctx && Math.round(engine.ctx.sampleRate) !== Math.round(sr)) {
        msg += ` Il modello è a ${sr / 1000} kHz ma la scheda è a ${(engine.ctx.sampleRate / 1000).toFixed(1)} kHz: `
          + 'il timbro cambia un po\'. Imposta la Focusrite a 48 kHz (Configurazione MIDI Audio) e riaccendi.';
        warn = true;
      }
    }
  }
  el.textContent = msg;
  el.classList.toggle('warn', warn);
}
engine.onNamStatus = (status) => updateNamInfo(status);

$('ampSelect').addEventListener('change', (e) => {
  const v = e.target.value;
  if (v === 'load') {
    $('ampSelect').value = ampSelectValue();
    $('namFile').click();
    return;
  }
  if (v === 'builtin') {
    setParam('ampModel', 'builtin');
  } else {
    engine.params.namModel = v.slice(4);
    setParam('ampModel', 'nam');
  }
  syncAmpUI();
});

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
    renderAmpSelect();
    syncAmpUI();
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
  if (engine.params.cabModel === 'custom' && !engine.customIR) engine.params.cabModel = '4x12';
  if (![...$('cabModel').options].some((o) => o.value === engine.params.cabModel)) engine.params.cabModel = '4x12';
  $('cabModel').value = engine.params.cabModel;
  syncChannelButtons();
  syncAmpUI();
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
  engine.setParams({ ampModel: 'builtin', ...preset });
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
for (const ir of CAB_IRS) $('cabIrGroup').appendChild(new Option(`IR · ${ir.name}`, `ir:${ir.id}`));
renderAmpSelect();
$('latency').value = devicePrefs.latency;
syncUI();
renderPresets();
if (!navigator.mediaDevices?.getUserMedia) {
  setStatus('Questo browser non supporta l\'ingresso audio. Apri la pagina da http://localhost con Chrome.', true);
} else {
  refreshDevices().catch(() => {});
}
requestAnimationFrame(drawMeters);
