// Ortnamn och miljönamn som tonas in när planet kommer till en ny ort eller miljö.
import { townInfluence } from './world/towns.js';
import { townName, BIOME_NAMES } from './names.js';
import { oceanMask, height, biomeWeights, WATER_LEVEL } from './world/heightfield.js';

const $ = (id) => document.getElementById(id);
const _bw = {};
const _ti = { w: 0, site: null };

// Vilken miljö planet är i, om någon är tydligt dominerande (styr även musiken)
export function moodAt(x, z) {
  if (oceanMask(x, z) > 0.6 && height(x, z) < WATER_LEVEL) return 'ocean';
  biomeWeights(x, z, _bw);
  let best = 'desert', bw = 0;
  for (const b of ['desert', 'dunes', 'steppe', 'forest', 'mountain']) if (_bw[b] > bw) { bw = _bw[b]; best = b; }
  return bw > 0.72 ? best : null;
}

export function showPlace(name, sub) {
  $('place-name').textContent = name;
  $('place-sub').textContent = sub;
  const el = $('place');
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

export class Places {
  constructor(discovery) {
    this.discovery = discovery;
    this.biome = 'desert'; this.town = null; this.shownAt = new Map();
    this.t = 0; this.lastBiomeShow = -99; this.clock = 0;
  }

  update(dt, pos, mood) {
    this.clock += dt;
    this.t += dt;
    if (this.t < 0.5) return;
    this.t = 0;
    const now = this.clock;
    const ti = townInfluence(pos.x, pos.z, _ti);
    if (ti.w > 0.6 && ti.site.id !== this.town) {
      this.town = ti.site.id;
      const last = this.shownAt.get(ti.site.id) ?? -1e9;
      const n = townName(ti.site);
      this.discovery.visitTown(ti.site, n.name);
      if (now - last > 240) { showPlace(n.name, n.sub); this.shownAt.set(ti.site.id, now); }
      return;
    }
    if (ti.w < 0.1) this.town = null;
    if (mood && mood !== this.biome && now - this.lastBiomeShow > 40 && !this.town) {
      this.biome = mood;
      this.lastBiomeShow = now;
      showPlace(BIOME_NAMES[mood].name, BIOME_NAMES[mood].sub);
    }
  }
}
