// Starten och landningen hemma: vad hjälptexten ska säga och när en landning räknas.
// Reglerna är rena funktioner så att de går att prova i node.
import { atHome } from '../world/home.js';

export const ROTATE = 25; // m/s, från den här farten bär vingarna
const GUIDED = 3; // hjälptexten visas de första starterna

// Vad spelaren behöver göra härnäst: 'throttle', 'lift' eller null
export function startAdvice({ onGround, speed, throttle, takeoffs }) {
  if (!onGround || takeoffs >= GUIDED) return null;
  // Planet rullar ut efter en landning: då är det bromsen som gäller
  if (speed > 3 && throttle < 0.5) return null;
  if (speed >= ROTATE) return 'lift';
  return throttle < 0.85 ? 'throttle' : null;
}

// En landning hemma räknas när planet har varit ute och flugit på riktigt
export const countsAsHome = (x, z, airTime) => airTime > 20 && atHome(x, z);

const km = (v) => v.toLocaleString('sv-SE', { maximumFractionDigits: 1, minimumFractionDigits: v < 10 ? 1 : 0 });

export class Guide {
  // ui: { place, chime, score, help, touch, tilting(), inverted() }
  constructor(discovery, ui) {
    this.discovery = discovery; this.ui = ui;
    const s = discovery.save; s.takeoffs ||= 0; s.homecomings ||= 0;
    this.from = s.km;
    this.now = undefined;
    this.counted = false;
    this.el = document.createElement('div');
    this.el.id = 'guide';
    document.body.appendChild(this.el);
  }

  text(k) {
    if (this.ui.touch) return k === 'throttle' ? 'Dra upp gasen' : `Dra spaken ${this.ui.inverted() ? 'nedåt' : 'uppåt'}`;
    return k === 'throttle' ? '<kbd>Shift</kbd> ger gas' : `<kbd>${this.ui.inverted() ? '↑' : '↓'}</kbd> lyfter nosen`;
  }

  update(flight, hide) {
    const s = this.discovery.save;
    // En start räknas först när planet har kommit en bit upp
    if (flight.onGround) this.counted = false;
    else if (!this.counted && flight.agl > 15) { this.counted = true; s.takeoffs++; this.from = s.km; this.discovery.persist(); if (s.takeoffs <= GUIDED) this.ui.help(); }
    let k = hide ? null : startAdvice({ onGround: flight.onGround, speed: flight.vel.length(), throttle: flight.throttle, takeoffs: s.takeoffs });
    // Med telefonens flyghjälp lyfter planet själv, då räcker det att dra på gas
    if (k === 'lift' && flight.assist) k = null;
    if (k === this.now) return;
    this.now = k;
    if (k) this.el.innerHTML = this.text(k);
    this.el.classList.toggle('show', !!k);
  }

  // Anropas vid varje landning. Svarar true om det var en landning hemma.
  landed(e, flight) {
    if (e.solid || !countsAsHome(flight.pos.x, flight.pos.z, e.airTime)) return false;
    const s = this.discovery.save, flown = s.km - this.from;
    s.homecomings++;
    this.discovery.persist();
    this.ui.chime('found');
    this.ui.score(e.soft ? 300 : 200, e.soft ? 'Mjuk hemkomst' : 'Hemkomst');
    this.ui.place('Hemma igen', `${km(flown)} km i luften`);
    return true;
  }
}
