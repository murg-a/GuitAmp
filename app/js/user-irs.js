// Le IR caricate dall'utente. presetNow dà il testo del preset in uso.
import { USER_CAB } from './catalog.js';
import { t } from './i18n.js';
import { irLibrary, sha256 } from './platform.js';

export async function userIrs({ host, set, run, notice }, presetNow) {
  let irs = await irLibrary.list().catch(() => []);
  const actions = {
    irs: () => irs,
    useIr: (ir) => run(host.ir?.sha === ir.sha ? set('cab.model', USER_CAB) : host.loadIr(ir)),
    addIr: () => run((async () => {
      const file = await host.openFile('.wav,audio/wav');
      if (!file) return;
      const bytes = await file.arrayBuffer();
      const ir = { sha: await sha256(bytes), name: file.name, bytes };
      irs = [...irs.filter((i) => i.sha !== ir.sha), ir];
      try { await host.loadIr(ir); } catch (err) {
        irs = irs.filter((i) => i !== ir);
        throw err;
      }
      await irLibrary.put(ir).catch(() => notice(t('The IR is playing, but it could not be saved: you will have to load it again.'), true));
    })()),
    removeIr: (ir) => run((async () => {
      await irLibrary.remove(ir.sha);
      irs = irs.filter((i) => i !== ir);
      host._emit('ir');
    })()),
  };
  let missing = '';
  function find(sha) {
    if (sha === missing) return;
    missing = sha;
    if (!sha) return;
    const ir = irs.find((i) => i.sha === sha);
    if (ir) run(host.loadIr(ir, false));
    else {
      const text = presetNow();
      const name = text && JSON.parse(text).files?.ir?.name;
      notice(name ? t('This preset uses an IR that is not on this computer ({name}): you are hearing the cab that goes with the amp.', { name })
        : t('This preset uses an IR that is not on this computer: you are hearing the cab that goes with the amp.'), true);
    }
  }
  /** Rimette nel motore la IR dell'ultima volta. */
  async function restore(sha) {
    const ir = irs.find((i) => i.sha === sha);
    if (ir) await run(host.loadIr(ir, false));
  }
  return { actions, find, restore };
}
