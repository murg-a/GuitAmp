// Pochi attrezzi per costruire la pagina senza librerie.

/** h('button', { class: 'x', onclick }, figli…). I testi non vengono mai letti come HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el[k] = v;
    else if (k === 'style') for (const [n, s] of Object.entries(v)) el.style.setProperty(n, s);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

/** Disegni scritti nel codice, mai testi dell'utente. */
export function svg(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild;
}

export const pressed = (el, on) => el.setAttribute('aria-pressed', String(!!on));
export const text = (el, s) => { if (el.textContent !== s) el.textContent = s; };

/** Apre un menu sotto (o accanto a) un punto, senza uscire dalla finestra. */
export function popAt(el, x, y) {
  el.showPopover();
  const r = el.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(x, innerWidth - r.width - 8))}px`;
  el.style.top = `${Math.max(8, Math.min(y, innerHeight - r.height - 8))}px`;
}

/** I valori dei parametri, con avviso solo a chi guarda quelli cambiati. */
export class Store {
  constructor(params) {
    this.params = new Map(params.map((p, i) => [p.id, { ...p, index: i }]));
    this.values = Float32Array.from(params, (p) => p.default);
    this.watchers = [];
  }
  param(id) { return this.params.get(id); }
  get(id) { return this.values[this.params.get(id).index]; }
  on(id) { return this.get(id) >= 0.5; }
  watch(ids, fn) {
    this.watchers.push({ at: ids.map((id) => this.params.get(id).index), fn });
    fn();
  }
  update(values) {
    const old = this.values;
    this.values = values;
    let any = false;
    for (const w of this.watchers) if (w.at.some((i) => values[i] !== old[i])) w.fn();
    for (let i = 0; i < values.length && !any; i++) any = values[i] !== old[i];
    return any;
  }
}
