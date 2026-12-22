// Il peso delle manopole, senza browser. Uso: node app/tests/knob.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.matchMedia = undefined;
const { Drag, FEEL, fromNorm, toNorm } = await import('../js/knob.js');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} invece di ${b}`);

test('i primi pixel non muovono nulla, poi si parte senza salti', () => {
  const d = new Drag(0.2, 0.5);
  assert.equal(d.move(FEEL.grip), 0.2);
  near(d.move(3), 0.2 + 3 / FEEL.travel);
});

test('sul valore predefinito la manopola si ferma', () => {
  const d = new Drag(0.4, 0.5);
  d.move(FEEL.grip + 0.1 * FEEL.travel + 1);
  assert.equal(d.value, 0.5);
  assert.equal(d.move(FEEL.notch - 2), 0.5);
  near(d.move(1 + 30), 0.5 + 30 / FEEL.travel);
});

test('con Shift è più fine e la tacca sparisce', () => {
  const d = new Drag(0.5, 0.5);
  near(d.move(FEEL.grip + 15, true), 0.5 + 15 / FEEL.fine);
});

test('al fine corsa si torna indietro subito', () => {
  const d = new Drag(0.9, 0);
  assert.equal(d.move(1000), 1);
  near(d.move(-30), 1 - 30 / FEEL.travel);
});

test('scala logaritmica: andata e ritorno', () => {
  const p = { min: 40, max: 1500, log: true };
  near(fromNorm(p, 0), 40);
  near(toNorm(p, fromNorm(p, 0.3)), 0.3);
});
