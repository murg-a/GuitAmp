// Browser e app native offrono all'interfaccia le stesse cose? Uso: node app/tests/hosts.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

// Quello che serve ai due file per caricarsi fuori da un browser. Il programma finto risponde sempre "niente".
let answer;
globalThis.document = { addEventListener() {} };
globalThis.AudioContext = class { setSinkId() {} };
globalThis.window = { __JUCE__: { backend: {
  addEventListener: (_, fn) => { answer = fn; },
  emitEvent: (_, { id }) => queueMicrotask(() => answer({ id, result: null })),
} } };
const native = await import('../js/native.js');
const web = { ...await import('../js/host.js'), ...await import('../js/storage.js') };

// L'elenco descritto in platform.js.
const HOST = ['init', 'params', 'call', 'on', 'presetValues', 'setPresets', 'loadIr', 'snapshot', 'restore',
  'power', 'powerOn', 'powerOff', 'devices', 'canPickOutput', 'usingBuiltIn', 'sampleRate', 'latency',
  'midiConnected', 'midiAllowed', 'connectMidi', 'openFile', 'saveFile'];
const STORAGE = { session: ['load', 'save'], myPresets: ['load', 'save'], irLibrary: ['list', 'put', 'remove'] };

for (const [where, side] of Object.entries({ browser: web, 'app native': native })) {
  test(`${where}: c'è tutto quello che l'interfaccia usa`, () => {
    const host = new side.Host();
    // params arriva con init().
    for (const name of HOST) if (name !== 'params') assert.ok(name in host, `manca Host.${name}`);
    for (const [name, calls] of Object.entries(STORAGE)) for (const c of calls) assert.equal(typeof side[name][c], 'function', `${name}.${c}`);
    assert.equal(typeof side.sha256, 'function');
  });
}
