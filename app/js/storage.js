// Quello che resta sul computer dell'utente: impostazioni, preset e IR.
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (err) { console.warn('Non riesco a salvare:', err); }
};

// Le chiavi hanno ancora il primo nome del progetto: cambiandole si perderebbe quello che è già salvato.
export const session = { load: () => read('guitamp.app.session', {}), save: (s) => write('guitamp.app.session', s) };

/** I preset dell'utente, come testi .tale. A differenza della sessione, un errore qui si vede. */
export const myPresets = {
  load: () => read('guitamp.app.presets', []).filter((t) => typeof t === 'string'),
  save: (list) => localStorage.setItem('guitamp.app.presets', JSON.stringify(list)),
};

// Le IR sono file binari: stanno in IndexedDB, con l'impronta SHA-256 come chiave.
let opening;
const open = () => (opening ??= new Promise((resolve, reject) => {
  const r = indexedDB.open('guitamp', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('irs', { keyPath: 'sha' });
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
}));
const irs = async (mode, fn) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction('irs', mode);
    const r = fn(t.objectStore('irs'));
    t.oncomplete = () => resolve(r.result);
    t.onerror = t.onabort = () => reject(t.error);
  });
};
export const irLibrary = {
  list: () => irs('readonly', (s) => s.getAll()),
  put: (ir) => irs('readwrite', (s) => s.put(ir)),
  remove: (sha) => irs('readwrite', (s) => s.delete(sha)),
};
export async function sha256(buffer) {
  const hash = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
