// Ogni testo dell'interfaccia ha la sua traduzione in ogni lingua? Uso: node app/tests/language.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { DEFAULT_LANGUAGE, LANGUAGES, number, t, tError, useLanguage } from '../js/i18n.js';

const REPO = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, REPO), 'utf8');
const files = (dir, end) => readdirSync(new URL(dir, REPO)).filter((f) => f.endsWith(end)).map((f) => dir + f);
const find = (paths, pattern) => paths.flatMap((p) => [...read(p).matchAll(pattern)].map((m) => m[1]));

const texts = new Set([
  // t('…') e later('…')
  ...find(files('app/js/', '.js').filter((f) => !f.endsWith('/i18n.js')), /\b(?:t|later)\('((?:[^'\\]|\\.)*)'/g).map((s) => s.replace(/\\(.)/g, '$1')),
  ...JSON.parse(read('presets/index.json')).map((f) => JSON.parse(read(`presets/${f}`)).name),
  // Gli errori del motore e delle app, senza il dettaglio dopo i due punti.
  ...find([...files('core/src/', '.cpp'), ...files('native/src/', '.cpp')], /(?:return |give\(|fail\(|error = |emit\("notice", |: String\()"([^"]* [^"]*)"/g).map((s) => s.replace(/: $/, '')),
]);
const holes = (s) => [...s.matchAll(/\{\w+\}/g)].map(String).sort();

test('i testi si trovano nel codice', () => {
  for (const s of ['Turn on', 'polyphonic', 'Classic rock', 'the IR is empty', 'cannot write']) assert.ok(texts.has(s), s);
});

for (const [code, { name, texts: translated }] of Object.entries(LANGUAGES)) {
  if (code === DEFAULT_LANGUAGE) continue;
  test(`${name}: non manca niente e non avanza niente`, () => {
    assert.deepEqual([...texts].filter((s) => !Object.hasOwn(translated, s)), [], 'senza traduzione');
    assert.deepEqual(Object.keys(translated).filter((s) => !texts.has(s)), [], 'non più usati');
    for (const [from, to] of Object.entries(translated)) assert.deepEqual(holes(to), holes(from), from);
  });
}

test('una lingua sconosciuta diventa quella predefinita', () => {
  assert.equal(useLanguage('xx'), DEFAULT_LANGUAGE);
  assert.equal(useLanguage(undefined), DEFAULT_LANGUAGE);
  assert.equal(t('Preset saved: {name}', { name: 'A' }), 'Preset saved: A');
  assert.equal(number(44.1), '44.1');
});

test('errori e numeri seguono la lingua', () => {
  assert.equal(useLanguage('it'), 'it');
  assert.equal(tError('cannot write: /home/a: b'), 'non riesco a scrivere: /home/a: b');
  assert.equal(tError('Device busy'), 'Device busy');
  assert.equal(number(44.1), '44,1');
});
