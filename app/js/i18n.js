// La lingua dell'interfaccia. Nel codice i testi sono in inglese, e t() cerca la traduzione.
// Per aggiungere una lingua: un file in lang/ come it.js e una riga qui sotto.
import it from './lang/it.js';

export const LANGUAGES = {
  en: { name: 'English', locale: 'en-US', texts: {} },
  it: { name: 'Italiano', locale: 'it-IT', texts: it },
};
export const DEFAULT_LANGUAGE = 'en';
let current = LANGUAGES[DEFAULT_LANGUAGE];

/** Sceglie la lingua. Va chiamata prima di costruire la pagina: i testi già scritti non cambiano. */
export function useLanguage(code) {
  const known = Object.hasOwn(LANGUAGES, code) ? code : DEFAULT_LANGUAGE;
  current = LANGUAGES[known];
  return known;
}

/** t('Preset saved: {name}', { name }). Senza traduzione resta l'inglese. */
export const t = (text, values = {}) => (current.texts[text] ?? text).replace(/\{(\w+)\}/g, (all, k) => String(values[k] ?? all));

/** Segna un testo scritto dove la lingua non si conosce ancora: chi lo mostra lo passa a t(). */
export const later = (text) => text;

/** Un errore del motore o del programma: "cosa è successo", o "cosa è successo: dettaglio". */
export function tError(message) {
  const [what, ...detail] = message.split(': ');
  return detail.length && current.texts[message] === undefined ? [t(what), ...detail].join(': ') : t(message);
}

export const number = (v, options) => v.toLocaleString(current.locale, options);
