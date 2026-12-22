// Preset di fabbrica. I preset dell'utente vengono salvati nel localStorage del browser.

export const FACTORY_PRESETS = {
  'Clean cristallino': {
    channel: 'clean', namModel: 'deluxe-a2', drive: 5, inputGain: 0, gateOn: false, gateThreshold: -78,
    bass: 5, mid: 4.5, treble: 5.5, presence: 5.5, master: 5.5,
    cabOn: true, cabModel: 'ir:eminence', micPosition: 2.5, micDistance: 3,
    delayOn: false, delayTime: 380, delayFeedback: 25, delayMix: 20,
    reverbOn: true, reverbDecay: 2.5, reverbMix: 25,
  },
  'Clean con delay': {
    channel: 'clean', namModel: 'deluxe-a2', drive: 5.5, inputGain: 0, gateOn: false, gateThreshold: -78,
    bass: 5, mid: 5, treble: 5, presence: 5, master: 6,
    cabOn: true, cabModel: 'ir:eminence', micPosition: 4, micDistance: 4,
    delayOn: true, delayTime: 420, delayFeedback: 30, delayMix: 22,
    reverbOn: true, reverbDecay: 2.2, reverbMix: 20,
  },
  'Rock classico': {
    channel: 'crunch', namModel: 'jcm', drive: 5, inputGain: 0, gateOn: true, gateThreshold: -68,
    bass: 5, mid: 5.5, treble: 5, presence: 5, master: 5.3,
    cabOn: true, cabModel: 'ir:celestion', micPosition: 3, micDistance: 2,
    delayOn: false, delayTime: 300, delayFeedback: 20, delayMix: 15,
    reverbOn: true, reverbDecay: 1.4, reverbMix: 12,
  },
  'Crunch blues': {
    channel: 'crunch', namModel: 'jcm', drive: 3.5, inputGain: 0, gateOn: true, gateThreshold: -73,
    bass: 5, mid: 6, treble: 4.5, presence: 5, master: 6,
    cabOn: true, cabModel: 'ir:celestion', micPosition: 5, micDistance: 3,
    delayOn: false, delayTime: 320, delayFeedback: 20, delayMix: 15,
    reverbOn: true, reverbDecay: 1.8, reverbMix: 18,
  },
  'High gain': {
    channel: 'lead', namModel: '5153', drive: 5, inputGain: 0, gateOn: true, gateThreshold: -60,
    bass: 5, mid: 5, treble: 5, presence: 5, master: 5.5,
    cabOn: true, cabModel: 'ir:mesa', micPosition: 3, micDistance: 1,
    delayOn: false, delayTime: 300, delayFeedback: 20, delayMix: 10,
    reverbOn: true, reverbDecay: 1.0, reverbMix: 6,
  },
  'Assolo con delay': {
    channel: 'lead', namModel: '5153', drive: 5, inputGain: 0, gateOn: true, gateThreshold: -64,
    bass: 5, mid: 6, treble: 5, presence: 5, master: 5.5,
    cabOn: true, cabModel: 'ir:mesa', micPosition: 4.5, micDistance: 3,
    delayOn: true, delayTime: 420, delayFeedback: 35, delayMix: 25,
    reverbOn: true, reverbDecay: 2.2, reverbMix: 20,
  },
  // ---------- Con i pedali ----------
  '5153 + Screamer (metal stretto)': {
    channel: 'lead', namModel: '5153', drive: 4.5, inputGain: 0, gateOn: true, gateThreshold: -60,
    bass: 5, mid: 5, treble: 5, presence: 5.5, master: 5.3,
    cabOn: true, cabModel: 'ir:mesa', micPosition: 3, micDistance: 1,
    delayOn: false, delayTime: 300, delayFeedback: 20, delayMix: 10,
    reverbOn: true, reverbDecay: 1.0, reverbMix: 5,
    tsOn: true, tsDrive: 0, tsTone: 6, tsLevel: 8.5,
  },
  'JCM800 spinto (Screamer)': {
    channel: 'crunch', namModel: 'jcm', drive: 5.5, inputGain: 0, gateOn: true, gateThreshold: -64,
    bass: 5, mid: 5, treble: 5, presence: 5, master: 5.3,
    cabOn: true, cabModel: 'ir:celestion', micPosition: 3, micDistance: 2,
    delayOn: false, delayTime: 300, delayFeedback: 20, delayMix: 12,
    reverbOn: true, reverbDecay: 1.4, reverbMix: 10,
    tsOn: true, tsDrive: 3, tsTone: 5.5, tsLevel: 7,
  },
  'Chainsaw svedese': {
    channel: 'crunch', namModel: 'jcm', drive: 4, inputGain: 0, gateOn: true, gateThreshold: -60,
    bass: 5, mid: 5, treble: 5, presence: 5, master: 5,
    cabOn: true, cabModel: 'ir:celestion', micPosition: 3, micDistance: 2,
    delayOn: false, delayTime: 300, delayFeedback: 20, delayMix: 10,
    reverbOn: true, reverbDecay: 1.2, reverbMix: 8,
    hmOn: true, hmDist: 8, hmLow: 10, hmHigh: 10, hmTame: 0, hmLevel: 5,
  },
  'Chainsaw domato (5153)': {
    channel: 'lead', namModel: '5153', drive: 3.5, inputGain: 0, gateOn: true, gateThreshold: -60,
    bass: 4.5, mid: 5, treble: 5, presence: 5, master: 5.3,
    cabOn: true, cabModel: 'ir:mesa', micPosition: 3.5, micDistance: 1.5,
    delayOn: false, delayTime: 300, delayFeedback: 20, delayMix: 10,
    reverbOn: true, reverbDecay: 1.0, reverbMix: 6,
    hmOn: true, hmDist: 6, hmLow: 8, hmHigh: 8, hmTame: 5, hmLevel: 5,
  },
  'Blues cremoso': {
    channel: 'clean', namModel: 'deluxe-a2', drive: 5.5, inputGain: 0, gateOn: true, gateThreshold: -74,
    bass: 5, mid: 5.5, treble: 5, presence: 5, master: 5.5,
    cabOn: true, cabModel: 'ir:eminence', micPosition: 3.5, micDistance: 3,
    delayOn: false, delayTime: 380, delayFeedback: 25, delayMix: 18,
    reverbOn: true, reverbDecay: 2.2, reverbMix: 20,
    bbOn: true, bbGain: 4.5, bbTone: 5.5, bbVolume: 6,
  },
  'Fuzz arrogante': {
    channel: 'clean', namModel: 'deluxe-a2', drive: 5, inputGain: 0, gateOn: true, gateThreshold: -62,
    bass: 5, mid: 5.5, treble: 5, presence: 5, master: 5.3,
    cabOn: true, cabModel: 'ir:eminence', micPosition: 4, micDistance: 3,
    delayOn: false, delayTime: 350, delayFeedback: 25, delayMix: 15,
    reverbOn: true, reverbDecay: 1.8, reverbMix: 15,
    bmOn: true, bmSustain: 7, bmTone: 4.5, bmVolume: 5,
  },
  'Fuzz + JCM (muro)': {
    channel: 'crunch', namModel: 'jcm', drive: 3.5, inputGain: 0, gateOn: true, gateThreshold: -60,
    bass: 5, mid: 6, treble: 5, presence: 5, master: 5,
    cabOn: true, cabModel: 'ir:celestion', micPosition: 4, micDistance: 2,
    delayOn: false, delayTime: 350, delayFeedback: 25, delayMix: 15,
    reverbOn: true, reverbDecay: 1.6, reverbMix: 12,
    bmOn: true, bmSustain: 8, bmTone: 6, bmVolume: 4.5,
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
