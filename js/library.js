// Modelli NAM e IR di cassa inclusi nel progetto (cartella assets/).
// Provengono dalla libreria open source di TONE3000 (licenza MIT, vedi assets/CREDITS.md).

export const NAM_MODELS = [
  { id: 'deluxe-a2', name: 'Fender Deluxe Reverb', file: 'assets/nam/deluxe-a2.nam' },
  { id: 'ac10', name: 'Vox AC10', file: 'assets/nam/ac10.nam' },
  { id: 'jc', name: 'Roland JC-120', file: 'assets/nam/jc.nam' },
  { id: 'dumble', name: 'Dumble Overdrive Special', file: 'assets/nam/dumble.nam' },
  { id: 'jcm', name: 'Marshall JCM800', file: 'assets/nam/jcm.nam' },
  { id: 'ampeg', name: 'Ampeg V-2', file: 'assets/nam/ampeg.nam' },
  { id: '5153', name: 'EVH 5153 (con boost)', file: 'assets/nam/5153.nam' },
];

export const CAB_IRS = [
  { id: 'celestion', name: 'Celestion', file: 'assets/ir/celestion.wav' },
  { id: 'eminence', name: 'Eminence', file: 'assets/ir/eminence.wav' },
  { id: 'mesa', name: 'Mesa', file: 'assets/ir/mesa.wav' },
  { id: 'ampeg', name: 'Ampeg', file: 'assets/ir/ampeg.wav' },
];

const cache = new Map();

/** Scarica un file una volta sola; le volte successive lo prende dalla memoria. */
function cachedFetch(url, read) {
  const key = `${read}:${url}`;
  if (!cache.has(key)) {
    const p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${r.status} scaricando ${url}`);
      return r[read]();
    });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return cache.get(key);
}

export const fetchText = (url) => cachedFetch(String(url), 'text');
// Copia: decodeAudioData "consuma" l'ArrayBuffer che riceve.
export const fetchArrayBuffer = (url) => cachedFetch(String(url), 'arrayBuffer').then((b) => b.slice(0));
