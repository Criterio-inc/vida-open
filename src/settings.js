// Inställningarna: en ruta med på och av, lika på telefonen och datorn. Valen sparas mellan gångerna.
const KEY = 'vida.val';
export const DEFAULTS = (touch) => ({ invert: false, free: false, assist: touch });

export function loadChoices(touch, raw) {
  const d = DEFAULTS(touch);
  let s = null;
  try { s = JSON.parse(raw); } catch { /* trasig rad, ta standardvalen */ }
  for (const k of Object.keys(d)) if (typeof s?.[k] === 'boolean') d[k] = s[k];
  return d;
}

// Raderna i rutan. text(på) beskriver läget som gäller just nu.
export const rows = (touch) => [
  { id: 'invert', name: 'Inverterad styrspak', text: (on) => (touch ? `Dra spaken ${on ? 'nedåt' : 'uppåt'} för att stiga` : `Pil ${on ? 'upp' : 'ned'} lyfter nosen`) },
  { id: 'free', name: 'Flyg fritt', text: (on) => (on ? 'Bara du och landskapet' : 'Ringar, poäng och flygningar är med') },
  { id: 'assist', name: 'Flyghjälp', text: (on) => (on ? 'Planet rätar upp sig när du släpper spaken' : 'Du styr allt själv, planet kan överstegra') },
  ...(touch ? [{ id: 'tilt', name: 'Styr genom att luta', text: (on) => (on ? 'Luta telefonen för att svänga och stiga' : 'Spaken under vänster tumme styr') }] : []),
];

export class Settings {
  // on: { apply(val, ändrat), tilt: { get(), set(on) }, canOpen(), closed() }
  constructor(touch, on) {
    this.on = on; this.open = false; this.rows = rows(touch);
    let raw = null; try { raw = localStorage.getItem(KEY); } catch { /* minns inte valen */ }
    this.val = loadChoices(touch, raw);
    this.el = document.createElement('div'); this.el.id = 'settings';
    this.el.innerHTML = `<div class="sheet" role="dialog" aria-label="Inställningar"><header><h2>Inställningar</h2><button class="shut" tabindex="-1" aria-label="Stäng"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>${this.rows.map((r) => `<button class="row" role="switch" data-s="${r.id}" tabindex="-1"><span><strong>${r.name}</strong><em></em></span><i></i></button>`).join('')}</div>`;
    document.body.appendChild(this.el);
    this.el.addEventListener('mousedown', (e) => e.preventDefault());
    // click: iOS släpper bara fram frågan om rörelsesensorn efter ett avslutat tryck
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-s]');
      if (b) this.toggle(b.dataset.s); else if (e.target === this.el || e.target.closest('.shut')) this.hide();
    });
    on.apply(this.val, null);
  }
  is(id) { return id === 'tilt' ? this.on.tilt.get() : this.val[id]; }
  async toggle(id) {
    if (id === 'tilt') await this.on.tilt.set(!this.on.tilt.get());
    else {
      this.val[id] = !this.val[id];
      try { localStorage.setItem(KEY, JSON.stringify(this.val)); } catch { /* minns inte valen */ }
      this.on.apply(this.val, id);
    }
    this.draw();
  }
  draw() {
    for (const r of this.rows) {
      const b = this.el.querySelector(`[data-s="${r.id}"]`), v = this.is(r.id);
      b.setAttribute('aria-checked', v); b.querySelector('em').textContent = r.text(v);
    }
  }
  show() { if (this.open || !this.on.canOpen()) return; this.draw(); this.open = true; this.el.classList.add('open'); }
  hide() { this.open = false; this.el.classList.remove('open'); }
}
