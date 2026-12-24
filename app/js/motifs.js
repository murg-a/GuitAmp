// I motivi a linee: ognuno racconta quello che il pezzo fa al suono. Qui solo geometria, i colori stanno nel CSS.
import { svg } from './dom.js';

const { PI, ceil, max, sin, sqrt, tanh } = Math;
const lines = (n, line) => Array.from({ length: n }, (_, i) => line(i)).join('');
const n1 = (v) => +v.toFixed(1);

// ---------- Forme d'onda che riempiono un riquadro W×H, una riga ogni gap ----------
const rows = (H, gap, amp, line) => lines(ceil((H + 2 * amp) / gap) + 1, (i) => line(i * gap - amp, i));
const soft = (x) => sin(2 * PI * x);
const clipped = (x) => tanh(2.4 * soft(x)) / 0.984;
/** lean sposta ogni riga rispetto a quella sopra. */
const wave = (W, H, { gap, amp, period, shape = soft, lean = 0, phase = 0 }) => rows(H, gap, amp, (y, i) => {
  const step = max(2, period / 40);
  let d = '';
  for (let x = 0; x < W + step; x += step) d += `${x ? 'L' : 'M'}${n1(x)} ${n1(y - amp * shape((x + i * lean) / period + phase))}`;
  return d;
});
const saw = (W, H, { gap, amp, period }) => rows(H, gap, amp, (y) => `M0 ${n1(y + amp)}`
  + lines(ceil(W / period), (i) => `L${n1((i + 0.8) * period)} ${n1(y - amp)}L${n1((i + 1) * period)} ${n1(y + amp)}`));
const square = (W, H, { gap, amp, period }) => rows(H, gap, amp, (y) => `M0 ${n1(y + amp)}`
  + lines(ceil(W / period), (i) => `V${n1(y - amp)}H${n1((i + 0.5) * period)}V${n1(y + amp)}H${n1((i + 1) * period)}`));
const circle = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

/** Un disegno. fit: 'none' si adatta al riquadro, 'slice' lo riempie, 'meet' ci sta dentro; senza, resta a grandezza naturale. */
const drawing = (d, box, fit) => svg(`<svg ${box ? `viewBox="0 0 ${box.join(' ')}" preserveAspectRatio="${fit === 'none' ? fit : `xMidYMid ${fit}`}" ` : ''}aria-hidden="true"><path d="${d}"/></svg>`);

// ---------- Ampli ----------
export const AMP_MOTIFS = [
  lines(30, (i) => `M-20 ${i * 9 - 14}${' q62 -34 125 0 t125 0'.repeat(5)}`),
  lines(30, (i) => `M-50 ${270 + i * 11}L430 ${i * 11 - 30}L1050 ${270 + i * 11}`),
  lines(30, (i) => circle(470, 115, 34 + i * 12)),
];

// ---------- Pedali ----------
// Più largo del pedale più largo: quello che avanza è tagliato.
const WIDE = [480, 230];
const DRIVES = {
  green: (W, H, k) => wave(W, H, { gap: 11 * k, amp: 15 * k, period: 92 * k, shape: clipped }),
  blue: (W, H, k) => wave(W, H, { gap: 11 * k, amp: 13 * k, period: 150 * k, lean: 9 * k }),
  chainsaw: (W, H, k) => saw(W, H, { gap: 11 * k, amp: 13 * k, period: 44 * k }),
  wizard: (W, H, k) => square(W, H, { gap: 23 * k, amp: 7.5 * k, period: 58 * k }),
};
const BOX = [244, 225];
const [W, H] = BOX;
const PITCH = [256, 140];
const pitch = {
  bend: lines(30, (i) => `M0 ${50 + i * 11}C128 ${50 + i * 11} 141 ${i * 11 - 150} 256 ${i * 11 - 160}`),
  drop: lines(24, (i) => `M0 ${i * 12.5 - 90}${lines(6, (j) => `H${n1(256 * (j + 1) / 6)}v9`)}`),
};
// Gli effetti seguono le manopole (0–10). Le radici tengono leggibili i valori bassi, che sono i più usati.
const EFFECTS = {
  /** Il suono e il suo doppio: Rate stringe le onde, Depth le allontana, Mix schiarisce il doppio. */
  chorus([rate, depth, mix]) {
    const w = { gap: 30, amp: 13, period: 270 - rate * 22 };
    return [wave(W, H, w), wave(W, H, { ...w, phase: 0.02 + depth * 0.036 }), sqrt(mix / 10)];
  },
  /** La nota e le ripetizioni: Time le distanzia, Repeats le fa durare, Mix le alza. */
  delay([time, repeats, mix]) {
    const group = (x, high) => lines(3, (j) => `M${n1(x + j * 7)} ${H - 10}v${n1(-high)}`);
    const step = 20 + time * 3.4;
    let high = (H - 20) * sqrt(mix / 10);
    let d = group(20, H - 20);
    for (let x = 20 + step; x < W && high > 4; x += step) {
      d += group(x, high);
      high *= 0.95 * sqrt(repeats / 10);
    }
    return [d];
  },
  /** La coda: Decay la allunga, Mix la alza. */
  reverb([decay, , mix]) {
    if (!(mix > 0)) return [''];
    const end = W * (0.4 + decay * 0.085);
    const high = (mix / 10) ** 0.25;
    return [lines(26, (i) => {
      const from = H - high * (H + 60 - i * 11);
      const to = H - 16 + i * 1.4;
      return `M0 ${n1(from)}C${n1(end * 0.3)} ${n1((from + H) * 0.45)} ${n1(end * 0.6)} ${n1(to - 6)} ${n1(end)} ${n1(to)}H${W + 1}`;
    })];
  },
};

/** Il motivo grande di un pedale. Per gli effetti ha anche move(posizioni delle manopole). */
export function pedalMotif(id) {
  if (DRIVES[id]) return { el: drawing(DRIVES[id](...WIDE, 1)) };
  if (pitch[id]) return { el: drawing(pitch[id], PITCH, 'none') };
  const el = svg(`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path/><path/></svg>`);
  const [first, second] = el.children;
  return {
    el,
    move(knobs) {
      const [a, b = '', opacity = 1] = EFFECTS[id](knobs);
      first.setAttribute('d', a);
      second.setAttribute('d', b);
      second.style.opacity = opacity.toFixed(2);
    },
  };
}

// ---------- Catena ----------
const SMALL = [300, 20];
const cones = (...at) => at.map(([x, y, r]) => circle(x, y, r) + circle(x, y, n1(r * 0.62)) + circle(x, y, n1(r * 0.24))).join('');
const TILES = {
  bend: () => drawing(lines(9, (i) => `M0 ${38 + i * 7}C30 ${34 + i * 7} 36 ${i * 7 - 24} 60 ${i * 7 - 30}`), [60, 48], 'none'),
  drop: () => drawing(lines(9, (i) => `M0 ${i * 11 - 26}H15v7H30v7H45v7H60`), [60, 48], 'none'),
  green: () => drawing(DRIVES.green(...SMALL, 0.45)),
  blue: () => drawing(DRIVES.blue(...SMALL, 0.45)),
  chainsaw: () => drawing(DRIVES.chainsaw(...SMALL, 0.42)),
  wizard: () => drawing(DRIVES.wizard(...SMALL, 0.4)),
  eq: () => drawing(lines(8, (i) => { const x = i * 10 + 5; return `M${x} 8V40M${x - 3.5} ${n1(24 + 10 * sin(i * 1.1))}h7`; }), [80, 48], 'none'),
  chorus: () => drawing(wave(56, 48, { gap: 14, amp: 6, period: 46 }) + wave(56, 48, { gap: 14, amp: 6, period: 46, phase: 0.22 }), [56, 48], 'none'),
  delay: () => drawing(lines(5, (i) => `M${8 + i * 10} 42v${n1(-36 * 0.68 ** i)}`), [56, 48], 'none'),
  reverb: () => drawing(lines(9, (i) => `M0 ${i * 6 - 2}C17 ${i * 3 + 24} 34 ${n1(42 + i * 1.2)} 57 ${44 + i}`), [56, 48], 'none'),
};
export const tileMotif = (id) => TILES[id]();
/** I tre ampli e le casse cambiano disegno insieme al modello. */
export const AMP_TILES = [
  wave(100, 48, { gap: 6, amp: 4, period: 40 }),
  lines(16, (i) => `M0 ${i * 7 + 20}L50 ${i * 7 - 24}L100 ${i * 7 + 20}`),
  lines(20, (i) => circle(50, 24, 5 + i * 5)),
];
export const ampTile = () => drawing('', [100, 48], 'slice');
// Un cono, due o quattro, come nelle casse vere. L'ultima è la IR dell'utente.
export const CAB_TILES = [
  cones([50, 24, 20]), cones([27, 24, 20], [73, 24, 20]),
  cones([14, 24, 11], [38, 24, 11], [62, 24, 11], [86, 24, 11]), cones([50, 24, 20]),
];
export const cabTile = () => drawing('', [100, 48], 'meet');
