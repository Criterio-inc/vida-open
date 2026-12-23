// Tavlan i hangaren med de fem flygningarna, raden under flygningen och resultatet efteråt.
import { flights, MEDALS, show, showLimit } from './list.js';
import { rivalTime, RIVAL } from './rival.js';

const ICON = {
  floden: '<path d="M3 17c3-2.6 5.4 2.6 8.4 0s5.6 2.6 9.6 0"/><path d="M3 20.6c3-2.6 5.4 2.6 8.4 0s5.6 2.6 9.6 0"/><circle cx="12" cy="8" r="5"/>',
  valven: '<path d="M2.5 20h19M4.5 20v-6a7.5 7.5 0 0 1 15 0v6M9 20v-5.5a3 3 0 0 1 6 0V20"/>',
  posten: '<rect x="3" y="6" width="18" height="12.5" rx="2"/><path d="m3.5 7.5 8.5 6.5 8.5-6.5"/>',
  ytan: '<path d="M3 19c3-2.6 5.4 2.6 8.4 0s5.6 2.6 9.6 0"/><path d="m3.5 11.5 17-4-7 7-2.6-2.7z"/>',
  tyst: '<ellipse cx="12" cy="18" rx="8.5" ry="3"/><path d="M12 3.5v12M8.5 12l3.5 3.5 3.5-3.5"/>',
};
const icon = (id) => `<svg class="ill" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${ICON[id]}</svg>`;
const TONE = { guld: ['#ffe9a8', '#dba531', '#a87414'], silver: ['#ffffff', '#bcc4ca', '#838d95'], brons: ['#f3c79c', '#b97845', '#824c25'] };
export function medal(kind, size = 34) {
  if (!kind) return `<svg class="medal" viewBox="0 0 40 40" width="${size}" height="${size}"><circle cx="20" cy="20" r="14.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3.2 4" opacity=".45"/></svg>`;
  const [a, b, c] = TONE[kind], id = `m-${kind}-${size}`;
  return `<svg class="medal" viewBox="0 0 40 40" width="${size}" height="${size}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs><circle cx="20" cy="20" r="16" fill="url(#${id})"/><circle cx="20" cy="20" r="12.6" fill="none" stroke="${c}" stroke-width="1" opacity=".6"/><path d="M8.5 21c4.5-3.4 8-3.4 11.5 0 3.5-3.4 7-3.4 11.5 0-4.3-1.2-8.3-.6-11.5 2.6-3.2-3.2-7.2-3.8-11.5-2.6z" fill="${c}" opacity=".85"/></svg>`;
}
const NAMES = { guld: 'Guld', silver: 'Silver', brons: 'Brons' };
const add = (id, html = '') => { const e = document.createElement('div'); e.id = id; e.innerHTML = html; document.body.appendChild(e); return e; };
const press = (el, sel, fn) => el.addEventListener('click', (e) => { const b = e.target.closest(sel); if (b) { e.preventDefault(); e.stopPropagation(); fn(b); } });

export class Board {
  // on: { start(id), close(), cancel(), again(), open() }
  constructor(save, on) {
    this.save = save; this.open = false;
    this.pill = add('flights-pill', `<button tabindex="-1">${medal('guld', 22)}<span>Flygningar</span></button>`);
    this.el = add('board'); this.bar = add('flight', '<b></b><span></span><small></small><button tabindex="-1" aria-label="Avbryt flygningen"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>');
    this.res = add('result');
    // Knapparna får aldrig fokus, annars skulle mellanslag (broms) klicka på dem
    for (const e of [this.pill, this.el, this.bar, this.res]) e.addEventListener('mousedown', (ev) => ev.preventDefault());
    press(this.pill, 'button', () => on.open());
    press(this.el, '[data-f]', (b) => on.start(b.dataset.f));
    press(this.el, '.shut', () => on.close());
    this.el.addEventListener('click', (e) => { if (e.target === this.el) on.close(); });
    press(this.bar, 'button', () => on.cancel());
    press(this.res, '[data-a]', (b) => (b.dataset.a === 'again' ? on.again() : this.hideResult()));
  }

  show() {
    const s = this.save.flights, n = Object.values(s).filter((x) => x.medal).length;
    this.el.innerHTML = `<div class="sheet"><header><h2>Flygningar</h2><p>${n ? `${n} av 5 medaljer` : 'Fem korta turer när du har lust'}</p><button class="shut" tabindex="-1" aria-label="Stäng"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header><div class="cards">${flights().map((f, i) => {
      const got = s[f.id], sig = rivalTime(f.id, got?.medal);
      return `<button class="card" data-f="${f.id}" tabindex="-1"><span class="top">${icon(f.id)}${medal(got?.medal)}</span><strong>${f.name}</strong><em>${f.line}</em><span class="limits">${MEDALS.map((m, k) => `<i style="--c:${TONE[m][1]}">${showLimit(f, f.limits[k])}</i>`).join('')}${sig ? `<i style="--c:#2f5f94">${RIVAL} ${showLimit(f, sig)}</i>` : ''}</span><small>${got ? `Bäst ${show(f, got.best)}` : 'Inte flugen än'}</small></button>`;
    }).join('')}</div></div>`;
    this.el.classList.add('open'); this.open = true; this.pill.classList.remove('show'); this.hideResult();
  }
  hide() { this.el.classList.remove('open'); this.open = false; }

  setPill(on) { if (on !== this.pillOn) { this.pillOn = on; this.pill.classList.toggle('show', on); document.body.classList.toggle('flights-near', on); } }

  // Raden under flygningen. null gömmer den.
  setBar(o) {
    if (!!o !== !!this.barOn) { this.barOn = !!o; this.bar.classList.toggle('show', !!o); document.body.classList.toggle('on-flight', !!o); }
    if (!o) return;
    const key = o.name + o.value + o.note + o.good;
    if (key === this.key) return;
    this.key = key;
    const [b, v, n] = this.bar.children; b.textContent = o.name; v.textContent = o.value; n.textContent = o.note;
    this.bar.classList.toggle('good', !!o.good);
  }

  result(f, value, { kind, best, record, why, rival }) {
    const next = kind === 'guld' ? '' : `${NAMES[MEDALS[(kind ? MEDALS.indexOf(kind) : 3) - 1]]} vid ${showLimit(f, f.limits[(kind ? MEDALS.indexOf(kind) : 3) - 1])}`;
    this.res.innerHTML = value == null
      ? `<div class="txt"><b>${why}</b><span>${f.name}</span></div>`
      : `${medal(kind, 64)}<div class="txt"><b>${kind ? NAMES[kind] : 'Ingen medalj'} · ${show(f, value)}</b>${rival ? `<span class="rival">${rival}</span>` : ''}<span>${record ? 'Ditt bästa hittills' : `Ditt bästa är ${show(f, best)}`}${next ? ` · ${next}` : ''}</span></div>`;
    this.res.innerHTML += `<div class="act"><button data-a="again" tabindex="-1">Igen</button><button data-a="on" tabindex="-1">Flyg vidare</button></div>`;
    this.res.classList.add('show'); document.body.classList.add('has-result');
    clearTimeout(this.resT); this.resT = setTimeout(() => this.hideResult(), 12000);
  }
  get showing() { return this.res.classList.contains('show'); }
  hideResult() { clearTimeout(this.resT); this.res.classList.remove('show'); document.body.classList.remove('has-result'); }
}
