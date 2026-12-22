// Nomi, colori e disposizione: tutto quello che l'interfaccia aggiunge ai parametri del core.

export const AMPS = [
  { id: 'lagoon', name: 'Lagoon', kind: 'clean', cab: 0 },
  { id: 'vulcan', name: 'Vulcan', kind: 'crunch', cab: 1 },
  { id: 'eclipse', name: 'Eclipse', kind: 'lead', cab: 2 },
];
export const AMP_KNOBS = [
  ['gate.threshold', 'Gate'], ['amp.gain', 'Gain'], ['amp.bass', 'Bass'], ['amp.middle', 'Middle'],
  ['amp.treble', 'Treble'], ['amp.presence', 'Presence'], ['amp.master', 'Master'],
];
export const CABS = [
  { name: '1x12 Eminence', note: 'consigliata con Lagoon' },
  { name: '2x12 Celestion', note: 'consigliata con Vulcan' },
  { name: '4x12 Mesa', note: 'consigliata con Eclipse' },
];
export const USER_CAB = 3;

// rows: le righe di manopole, [parametro, etichetta]
export const PEDALS = {
  bend: { name: 'Pitch Bend', color: '#a13a3c', note: 'fino a un\'ottava sopra', rows: [[['position', 'Pedale'], ['mix', 'Mix']]] },
  drop: { name: 'Drop tune', color: '#1b1a1e', note: 'polifonico', rows: [[['semitones', 'Semitoni']]] },
  green: { name: 'Green Scream', color: '#3b6d50', note: 'overdrive', rows: [[['drive', 'Drive'], ['tone', 'Tone'], ['level', 'Level']]] },
  blue: { name: 'Blue Drive', color: '#4c6a96', note: 'overdrive', rows: [[['gain', 'Gain'], ['tone', 'Tone'], ['volume', 'Volume']]] },
  chainsaw: { name: 'Chainsaw Grit', color: '#a4561f', note: 'distorsione', rows: [[['low', 'Low'], ['high', 'High']], [['dist', 'Dist'], ['tight', 'Tight'], ['level', 'Level']]] },
  wizard: { name: 'Wizard Fuzz', color: '#bdb9bf', ink: '#33101a', note: 'fuzz', rows: [[['sustain', 'Sustain'], ['tone', 'Tone'], ['volume', 'Volume']]] },
  chorus: { name: 'Slow Tide', short: 'Chorus', color: '#7b4a72', note: 'chorus', rows: [[['rate', 'Rate'], ['depth', 'Depth'], ['mix', 'Mix']]] },
  delay: { name: 'Midnight Echo', short: 'Delay', color: '#2b3350', note: 'delay analogico', rows: [[['time', 'Time'], ['repeats', 'Repeats'], ['mix', 'Mix']]] },
  reverb: { name: 'Marble Plate', short: 'Riverbero', color: '#c6c4bf', ink: '#1c1b1f', note: 'riverbero a piastra', rows: [[['decay', 'Decay'], ['tone', 'Tone'], ['mix', 'Mix']]] },
};
export const DRIVES = [['green', 'blue'], ['chainsaw', 'wizard']];
export const EFFECTS = ['chorus', 'delay', 'reverb'];

export const BANDS = [['eq.80', '80'], ['eq.160', '160'], ['eq.320', '320'], ['eq.640', '640'],
  ['eq.1250', '1.2k'], ['eq.2500', '2.5k'], ['eq.5000', '5k'], ['eq.10000', '10k']];

const NOTES = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
export const noteName = (midi) => NOTES[((midi % 12) + 12) % 12];
/** Nota più vicina e distanza in centesimi. */
export function readPitch(hz) {
  const n = 69 + 12 * Math.log2(hz / 440);
  return { note: noteName(Math.round(n)), cents: Math.round(100 * (n - Math.round(n))) };
}

const fixed = (v, d) => v.toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false });
const signed = (v) => { const n = Math.round(v); return `${n > 0 ? '+' : ''}${n}`; };

/** Il valore di un parametro come si legge sullo schermo. */
export function show(p, v) {
  if (p.id === 'output.level' && v <= p.min) return 'muto';
  if (p.id === 'gate.threshold') return `${Math.round(v)} dB`;
  switch (p.unit) {
    case 'dB': return `${signed(v)} dB`;
    case '%': return `${Math.round(v)}%`;
    case 'ms': return `${Math.round(v)} ms`;
    case 'Hz': return `${fixed(v, 1)} Hz`;
    case 's': return `${fixed(v, 1)} s`;
    case 'st': return `${Math.round(v)}`;
    default: return fixed(v, 1);
  }
}
export { signed };
