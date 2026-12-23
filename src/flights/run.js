// En pågående flygning: klockan, målen i tur och ordning och resultatet. Ren logik utan grafik.
import { insideOpening, toArchLocal } from '../world/arches.js';
import { height, WATER_LEVEL } from '../world/heightfield.js';
import { HOME, atHome } from '../world/home.js';

const MISS = 3; // sekunder för en missad ring

export class FlightRun {
  constructor(def) {
    this.def = def;
    this.next = 0;      // målet på tur
    this.time = 0;      // sekunder på klockan
    this.low = 0;       // sekunder nära vattnet
    this.running = def.clock === 'now';
    this.done = false;
    this.side = null;
    this.flown = false;
    this.events = [];   // { type: 'start' | 'pass' | 'miss' | 'high' | 'end', ... }
  }
  get goal() { return this.def.goals[this.next]; }
  // Talet som visas under flygningen
  get value() { return this.def.unit === 'low' ? this.low : this.time; }

  // f: planet. landed: sättningen den här bilden, eller null
  update(dt, f, landed = null) {
    if (this.done) return;
    const p = f.pos, g = this.goal;
    if (this.def.engineOff && f.crashed) { this.end(null, 'Planet tog i marken'); return; }
    if (this.running) this.time += dt;
    if (!f.onGround && f.agl > 3) {
      this.flown = true;
      if (!this.running && this.def.clock === 'liftoff') this.begin();
    }
    if (g.type === 'ring' || g.type === 'arch') this.through(g, p);
    else if (g.type === 'drop') {
      if (Math.hypot(p.x - g.x, p.z - g.z) < g.r) { if (p.y < g.ceiling) this.pass(g); else if (!this.told) { this.told = true; this.events.push({ type: 'high' }); } } else this.told = false;
    } else if (g.type === 'low') {
      this.isLow = !f.onGround && f.agl < g.below && height(p.x, p.z) < WATER_LEVEL;
      if (this.isLow) { if (!this.running) this.begin(); this.low += dt; }
      if (this.time >= this.def.seconds) this.end(this.low);
    } else if (g.type === 'land' && landed && this.flown) {
      const home = !landed.solid && atHome(p.x, p.z);
      if (g.mark) this.end(home ? Math.hypot(p.x - HOME.x, p.z - HOME.z) : null, 'Utanför banan');
      else if (home) this.end(this.time);
    }
  }

  // Ringen eller valvet passeras när planet byter sida om dess plan
  through(g, p) {
    const v = (p.x - g.x) * g.dir[0] + (p.z - g.z) * g.dir[1], u = (p.x - g.x) * -g.dir[1] + (p.z - g.z) * g.dir[0];
    const before = this.side;
    this.side = Math.abs(v) < 150 ? Math.sign(v) : null;
    if (!before || !this.side || before === this.side) return;
    const hit = g.arch ? insideOpening(g.arch, toArchLocal(g.arch, p.x, p.z).u, p.y - g.arch.base) : Math.hypot(u, p.y - g.y) < g.r * 1.08;
    if (hit) { if (!this.running) this.begin(); this.pass(g); } else if (g.type === 'ring' && this.running && this.side > 0 && Math.abs(u) < 160) { this.time += MISS; this.pass(g, 'miss'); }
  }

  begin() { this.running = true; this.events.push({ type: 'start' }); }
  pass(g, type = 'pass') {
    this.events.push({ type, goal: g, index: this.next });
    this.side = null;
    if (this.next === this.def.goals.length - 1) this.end(this.time); else this.next++;
  }
  // value null: flygningen räknas inte
  end(value, why) { this.done = true; this.events.push({ type: 'end', value, why }); }
}
