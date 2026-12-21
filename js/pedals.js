// I quattro pedali di distorsione (il DSP è in worklets/pedals.js).
// Nomi "ispirati a": i pedali originali sono citati solo come riferimento.

export const PEDALS = [
  {
    id: 'ts', name: 'Green Screamer', ref: 'Ibanez TS808 Tube Screamer',
    hint: 'Overdrive con la gobba sui medi. Drive basso e Level alto: il boost classico davanti al 5153.',
    knobs: [['drive', 'Drive', 5], ['tone', 'Tone', 5], ['level', 'Level', 5]],
  },
  {
    id: 'hm', name: 'Chainsaw', ref: 'Boss HM-2 (made in Japan)',
    hint: 'Il "chainsaw" svedese. Doma: a 0 è l\'originale; alzandola stringe i bassi e ammorbidisce le spinte del Color Mix, senza togliere grinta.',
    knobs: [['dist', 'Distortion', 6], ['low', 'Low', 7], ['high', 'High', 7], ['tame', 'Doma', 0], ['level', 'Level', 5]],
  },
  {
    id: 'bb', name: 'Blues Cream', ref: 'Marshall Bluesbreaker / Analogman King of Tone',
    hint: 'Overdrive trasparente e cremoso: risponde al tocco e si pulisce col volume della chitarra.',
    knobs: [['gain', 'Gain', 4], ['tone', 'Tone', 5], ['volume', 'Volume', 5]],
  },
  {
    id: 'bm', name: 'Ram Fuzz', ref: 'Electro-Harmonix Big Muff Pi "Ram\'s Head"',
    hint: 'Fuzz a muro di sustain. Tone a metà = medi scavati; verso destra taglia di più.',
    knobs: [['sustain', 'Sustain', 6], ['tone', 'Tone', 5], ['volume', 'Volume', 5]],
  },
];

export const PEDAL_IDS = PEDALS.map((p) => p.id);
export const pedalParam = (id, knob) => `${id}${knob[0].toUpperCase()}${knob.slice(1)}`;

/** Parametri dei pedali: tutti spenti, manopole come le metteresti di solito. */
export const PEDAL_DEFAULTS = (() => {
  const out = { pedalOrder: [...PEDAL_IDS] };
  for (const p of PEDALS) {
    out[`${p.id}On`] = false;
    for (const [k, , v] of p.knobs) out[pedalParam(p.id, k)] = v;
  }
  return out;
})();

export const isPedalParam = (name) => name === 'pedalOrder' || /^(ts|hm|bb|bm)[A-Z]/.test(name);

/** Messaggio per il worklet con lo stato completo della pedaliera. */
export function pedalMessage(params) {
  const order = Array.isArray(params.pedalOrder) ? params.pedalOrder : PEDAL_IDS;
  const msg = { order: PEDAL_IDS.every((id) => order.includes(id)) ? order : PEDAL_IDS };
  for (const p of PEDALS) {
    const m = { on: !!params[`${p.id}On`] };
    for (const [k] of p.knobs) m[k] = Number(params[pedalParam(p.id, k)]);
    msg[p.id] = m;
  }
  return msg;
}
