// Preset di fabbrica. I preset dell'utente vengono salvati nel localStorage del browser.

export const FACTORY_PRESETS = {
  'Clean cristallino': {
    channel: 'clean', drive: 3, inputGain: 0, gateOn: false, gateThreshold: -70,
    bass: 5, mid: 4.5, treble: 6.5, presence: 6, master: 6,
    cabOn: true, cabModel: '1x12',
    delayOn: false, delayTime: 380, delayFeedback: 25, delayMix: 20,
    reverbOn: true, reverbDecay: 2.5, reverbMix: 25,
  },
  'Blues crunch': {
    channel: 'crunch', drive: 4, inputGain: 0, gateOn: true, gateThreshold: -65,
    bass: 5, mid: 6, treble: 5, presence: 5, master: 6,
    cabOn: true, cabModel: '2x12',
    delayOn: false, delayTime: 320, delayFeedback: 20, delayMix: 15,
    reverbOn: true, reverbDecay: 1.6, reverbMix: 15,
  },
  'Rock classico': {
    channel: 'crunch', drive: 7.5, inputGain: 0, gateOn: true, gateThreshold: -60,
    bass: 5.5, mid: 6.5, treble: 6, presence: 5.5, master: 5.5,
    cabOn: true, cabModel: '4x12',
    delayOn: false, delayTime: 300, delayFeedback: 20, delayMix: 15,
    reverbOn: true, reverbDecay: 1.4, reverbMix: 12,
  },
  'Metal moderno': {
    channel: 'lead', drive: 8, inputGain: 2, gateOn: true, gateThreshold: -50,
    bass: 6, mid: 3.5, treble: 6.5, presence: 6, master: 5,
    cabOn: true, cabModel: '4x12',
    delayOn: false, delayTime: 300, delayFeedback: 20, delayMix: 10,
    reverbOn: true, reverbDecay: 1.0, reverbMix: 6,
  },
  'Assolo con delay': {
    channel: 'lead', drive: 6.5, inputGain: 0, gateOn: true, gateThreshold: -58,
    bass: 5, mid: 7, treble: 5.5, presence: 5.5, master: 5.5,
    cabOn: true, cabModel: '2x12',
    delayOn: true, delayTime: 420, delayFeedback: 35, delayMix: 25,
    reverbOn: true, reverbDecay: 2.2, reverbMix: 20,
  },
};

const STORAGE_KEY = 'guitamp.userPresets';

export function loadUserPresets() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

export function saveUserPreset(name, params) {
  const all = loadUserPresets();
  all[name] = params;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}

export function deleteUserPreset(name) {
  const all = loadUserPresets();
  delete all[name];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}
