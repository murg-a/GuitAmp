// Ampli (modelli NAM) e IR di cassa inclusi nel progetto (cartella assets/).
// Provengono dalla libreria open source di TONE3000 (licenza MIT, vedi assets/CREDITS.md).

export const CAB_IRS = [
  { id: 'eminence', name: '1x12 Eminence', file: 'assets/ir/eminence.wav' },
  { id: 'celestion', name: '2x12 Celestion', file: 'assets/ir/celestion.wav' },
  { id: 'mesa', name: '4x12 Mesa', file: 'assets/ir/mesa.wav' },
];

// I tre canali dell'ampli: ognuno è un ampli vero (modello NAM) con la sua cassa abbinata.
export const AMPS = [
  { channel: 'clean', label: 'Clean', name: 'Fender Deluxe Reverb', nam: 'deluxe-a2', file: 'assets/nam/deluxe-a2.nam', ir: 'eminence' },
  { channel: 'crunch', label: 'Crunch', name: 'Marshall JCM800', nam: 'jcm', file: 'assets/nam/jcm.nam', ir: 'celestion' },
  { channel: 'lead', label: 'Lead', name: 'EVH 5153', nam: '5153', file: 'assets/nam/5153.nam', ir: 'mesa' },
];

export const NAM_MODELS = AMPS.map((a) => ({ id: a.nam, name: a.name, file: a.file }));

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
