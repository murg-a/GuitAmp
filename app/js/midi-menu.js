// Clic destro su un comando: assegnare o togliere il MIDI, tornare al valore iniziale.
import { h, popAt } from './dom.js';

export function midiMenu({ host, run, save }, connectMidi) {
  const context = h('div', { class: 'menu', popover: 'auto' });
  let learning = '';
  document.addEventListener('contextmenu', (e) => {
    const el = e.target.closest('[data-param]');
    if (!el) return;
    e.preventDefault();
    run((async () => {
      const id = el.dataset.param;
      const settings = JSON.parse(await host.call('saveSettings'));
      const now = settings.midi.find((b) => b.target === id);
      const item = (label, fn) => h('button', { class: 'menu-item', onclick: () => { context.hidePopover(); run(fn()); } }, label);
      context.replaceChildren(
        h('h3', {}, now ? `MIDI: CC ${now.cc}${now.channel >= 0 ? `, canale ${now.channel + 1}` : ''}` : 'MIDI: non assegnato'),
        item('Assegna MIDI', async () => {
          if (!host.midiConnected) await connectMidi();
          await host.call('learn', id);
        }),
        ...(now ? [item('Togli MIDI', async () => {
          settings.midi = settings.midi.filter((b) => b.target !== id);
          await host.call('loadSettings', JSON.stringify(settings));
          save();
        })] : []),
        ...(el.reset ? [item('Valore iniziale', async () => el.reset())] : []));
      const r = el.getBoundingClientRect();
      popAt(context, e.clientX || r.left, e.clientY || r.bottom);
    })());
  });
  const learnBar = h('div', { class: 'learn', hidden: true }, h('span', {}, 'Muovi una manopola o premi un interruttore sul controller…'),
    h('button', { class: 'plain', onclick: () => run(host.call('learn', '')) }, 'Annulla'));
  function showLearning(id) {
    if (id === learning) return;
    for (const el of document.querySelectorAll('.learning')) el.classList.remove('learning');
    if (id) document.querySelector(`[data-param="${id}"]`)?.classList.add('learning');
    learnBar.hidden = !id;
    learning = id;
    if (!id) save();
  }
  return { context, learnBar, showLearning };
}
