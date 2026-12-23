// I preset nell'intestazione: nome, frecce, elenco, salvataggio e file.
import { h, popAt, text } from './dom.js';
import { t } from './i18n.js';
import { myPresets } from './platform.js';

/** factory e mine sono testi .guitamp: quelli di fabbrica e quelli dell'utente. */
export function presetBox({ host, store, run, notice }, factory, mine) {
  const presetName = h('span', { class: 'preset-name' });
  const presetNote = h('small');
  let current = -1; // posizione nell'elenco: prima quelli di fabbrica, poi i propri
  let base = null; // valori del preset scelto, per capire se il suono è stato toccato
  const list = () => [...factory, ...mine];
  const nameOf = (text_) => JSON.parse(text_).name || t('Untitled');
  /** Il nome da mostrare: quelli di fabbrica si traducono, quelli dell'utente no. */
  const shownName = (i) => (i < factory.length ? t(nameOf(factory[i])) : nameOf(mine[i - factory.length]));

  function showPreset() {
    text(presetName, current < 0 ? t('Choose a preset') : shownName(current));
    const touched = base && host.params.some((p, i) => p.preset && Math.abs(base[i] - store.values[i]) > 1e-3 * (p.max - p.min));
    text(presetNote, touched ? t('edited') : '');
  }
  const selectPreset = (i) => run(host.call('selectPreset', i));
  const stepPreset = (d) => selectPreset(current < 0 ? 0 : (current + d + list().length) % list().length);

  async function changeMine(next, select) {
    await myPresets.save(next); // se lo spazio è finito l'errore arriva qui, prima di toccare l'elenco
    mine = next;
    await host.setPresets(list());
    if (select >= 0) await host.call('selectPreset', select);
  }

  /** Aggiunge un preset ai propri; con lo stesso nome lo sostituisce. */
  async function keepPreset(text_) {
    const name = nameOf(text_);
    const at = mine.findIndex((m) => nameOf(m) === name);
    const next = at < 0 ? [...mine, text_] : mine.with(at, text_);
    await changeMine(next, factory.length + (at < 0 ? mine.length : at));
  }

  const saveName = h('input', { type: 'text', required: true, maxlength: 60, autocomplete: 'off', 'aria-label': t('Preset name'), oninput: () => labelSave() });
  const saveButton = h('button', { class: 'strong', value: 'ok' });
  const labelSave = () => text(saveButton, mine.some((m) => nameOf(m) === saveName.value.trim()) ? t('Replace') : t('Save'));
  const saveDialog = h('dialog', {}, h('form', { method: 'dialog' }, h('h2', {}, t('Save preset')), saveName,
    h('div', { class: 'buttons' }, h('button', { class: 'plain', type: 'button', onclick: () => saveDialog.close('') }, t('Cancel')), saveButton)));
  saveDialog.onclose = () => {
    const name = saveName.value.trim();
    if (saveDialog.returnValue !== 'ok' || !name) return;
    run((async () => {
      await keepPreset(await host.call('savePreset', name));
      notice(t('Preset saved: {name}', { name }));
    })());
  };
  function askSave() {
    const name = current < 0 ? '' : shownName(current);
    saveName.value = current >= factory.length ? name : name && t('{name} (mine)', { name });
    labelSave();
    saveDialog.returnValue = '';
    saveDialog.showModal();
    saveName.select();
  }

  const menu = h('div', { class: 'menu presets-menu', popover: 'auto' });
  function drawMenu() {
    const item = (text_, i) => h('div', { class: 'menu-row' },
      h('button', { class: 'menu-item', 'aria-pressed': String(i === current), onclick: () => { menu.hidePopover(); selectPreset(i); } }, h('small', {}, i + 1), shownName(i)),
      i >= factory.length && removeButton(text_, i));
    menu.replaceChildren(
      h('h3', {}, t('Factory')), ...factory.map(item),
      ...(mine.length ? [h('h3', {}, t('Yours')), ...mine.map((m, i) => item(m, factory.length + i))] : []),
      h('div', { class: 'buttons' },
        h('button', { class: 'plain', onclick: () => run(importPreset()) }, t('Open a file')),
        h('button', { class: 'plain', onclick: () => run(exportPreset()) }, t('Export'))));
  }
  function removeButton(text_, i) {
    const b = h('button', { class: 'menu-remove', 'aria-label': t('Delete {name}', { name: nameOf(text_) }) }, '×');
    b.onclick = () => {
      if (!b.classList.contains('sure')) {
        b.classList.add('sure');
        text(b, t('Delete'));
        return;
      }
      const left = mine.filter((m) => m !== text_);
      // Il suono resta com'è: sparisce solo dall'elenco.
      run((async () => {
        const { sound } = await host.snapshot();
        await changeMine(left, current === i ? -1 : current > i ? current - 1 : current);
        await host.call('loadPreset', sound);
        drawMenu();
      })());
    };
    return b;
  }
  async function importPreset() {
    const file = await host.openFile('.guitamp,application/json');
    if (!file) return;
    menu.hidePopover();
    const content = await file.text();
    await host.presetValues(content); // se il file non va bene si ferma qui
    await keepPreset(content);
    notice(t('Preset opened: {name}', { name: nameOf(content) }));
  }
  async function exportPreset() {
    const name = current < 0 ? 'GuitAmp' : shownName(current);
    host.saveFile(`${name.replace(/[\\/:*?"<>|]/g, '-')}.guitamp`, await host.call('savePreset', name));
  }

  const presetButton = h('button', { class: 'preset', 'aria-haspopup': 'true', title: t('All presets'), onclick: () => {
    drawMenu();
    const r = presetButton.getBoundingClientRect();
    popAt(menu, r.left + r.width / 2 - 170, r.bottom + 6);
  } }, presetName, presetNote);
  const el = h('div', { class: 'preset-box' },
    h('button', { class: 'arrow', 'aria-label': t('Previous preset'), onclick: () => stepPreset(-1) }, '‹'), presetButton,
    h('button', { class: 'arrow', 'aria-label': t('Next preset'), onclick: () => stepPreset(1) }, '›'),
    h('button', { class: 'save', onclick: askSave }, t('Save')));

  async function readBase(i) {
    const values = await host.presetValues(list()[i]);
    if (i !== current) return; // nel frattempo ne è stato scelto un altro
    base = values;
    showPreset();
  }
  /** Il motore dice quale preset è in uso. Vero se è cambiato. */
  function follow(preset) {
    if (preset === current) return false;
    current = preset;
    base = null;
    if (current >= 0) run(readBase(current));
    return true;
  }

  return {
    el, menu, saveDialog, list, follow,
    draw: showPreset,
    /** Il testo del preset in uso, o null. */
    now: () => (current < 0 ? null : list()[current]),
    /** Come ritrovare il preset in uso alla prossima apertura. */
    remember: () => (current < 0 ? null : { mine: current >= factory.length, name: nameOf(list()[current]) }),
    /** La posizione nell'elenco di quello che dà remember(), o -1. */
    find(p) {
      if (!p) return -1;
      const at = (p.mine ? mine : factory).findIndex((x) => nameOf(x) === p.name);
      return at >= 0 && p.mine ? at + factory.length : at;
    },
  };
}
