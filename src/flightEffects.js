// Det som syns och hörs av flygningen: vingspetsvirvlar, damm och stänk, sättningar och krascher.
import * as THREE from 'three';
import { height, WATER_LEVEL } from './world/heightfield.js';
import { MOBILE } from './style.js';

// Varför en landning slutade i krasch. Texten står kvar en stund efter omstarten.
const LANDING_WHY = {
  slope: 'Marken lutar för mycket',
  bank: 'Vingarna var inte plana',
  noseLow: 'Nosen pekade nedåt',
  noseHigh: 'Nosen pekade för högt',
  steep: 'För brant inflygning',
  fast: 'För hög fart · landa under 160 km/h',
  slow: 'För låg fart',
};

const _tip = new THREE.Vector3();
const _side = new THREE.Vector3();
const _v = new THREE.Vector3();

// why: kraschen har redan förklarats för spelaren
export function createFlightEffects({ flight, plane, trails, particles, chase, sound, input, guide, discovery, crumbs, airEffects, toast }) {
  let brakeHint = MOBILE ? -1 : 0; // sekunder kvar till tipset om bromsen, −1 när det är förbrukat
  const fx = { why: false, update: effects };
  return fx;

  function effects(dt) {
    const q = flight.quat;
    const speed = flight.vel.length();
    // Vingspetsvirvlar: syns mer vid hög belastning och fart
    const a = THREE.MathUtils.clamp((flight.gLoad - 1.05) * 0.45 + (speed - 40) / 140, 0, 0.75) * (flight.onGround ? 0 : 1);
    _side.set(0, 1, 0).applyQuaternion(q);
    plane.tips.forEach((t, i) => {
      _tip.copy(t).applyQuaternion(q).add(flight.pos);
      trails[i].push(_tip, _side, a);
    });

    // Damm och stänk nära marken
    const agl = flight.agl;
    if (agl < 14 && speed > 8) {
      const hg = height(flight.pos.x, flight.pos.z);
      const overWater = hg < WATER_LEVEL + 0.2;
      const k = (1 - Math.max(0, agl) / 14) * Math.min(1, speed / 40);
      const n = Math.random() < k * dt * 60 ? (flight.onGround ? 2 : 1) : 0;
      for (let i = 0; i < n; i++) {
        const p = flight.pos.clone();
        p.x += (Math.random() - 0.5) * 6; p.z += (Math.random() - 0.5) * 6;
        p.y = Math.max(hg, WATER_LEVEL) + 0.3;
        _v.copy(flight.vel).multiplyScalar(0.15).add(new THREE.Vector3((Math.random() - 0.5) * 6, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 6));
        if (overWater) particles.emit(p, _v.setY(3 + Math.random() * 4), { color: '#ffffff', alpha: 0.55, size: 1.2, grow: 4, life: 1.0 });
        else particles.emit(p, _v, { color: '#e2bf92', alpha: 0.42, size: 2.5, grow: 9, life: 2.2 });
      }
    }

    airEffects(dt);

    // Första landningen: rullar planet vidare utan broms kommer ett tips
    if (brakeHint > 0) {
      if (input.brake) brakeHint = -1; // hittade bromsen själv
      else if (!flight.onGround || speed < 10) brakeHint = 0; // lyfte igen eller stannade: nytt försök vid nästa landning
      else if ((brakeHint -= dt) <= 0) { brakeHint = -1; toast('Mellanslag bromsar', 2800); }
    }

    for (const e of flight.events) {
      if (e.type === 'touchdown') {
        sound.thump(e.soft ? 0.5 : e.hard ? 1.5 : 1);
        if (e.hard) chase.shake = Math.min(1, chase.shake + 0.6);
        if (e.airTime > 3 && brakeHint === 0) brakeHint = 2.2;
        for (let i = 0; i < (e.hard ? 26 : 14); i++) {
          const p = flight.pos.clone(); p.y -= 1.6;
          particles.emit(p, new THREE.Vector3((Math.random() - 0.5) * 10, 1 + Math.random() * 3, (Math.random() - 0.5) * 10),
            { color: '#e2bf92', alpha: 0.5, size: 3, grow: 10, life: 2.5 });
        }
        if (guide.landed(e, flight)) crumbs.length = 0;
        else if (e.airTime > 3 && !discovery.landed(flight, e.solid)) toast(e.solid ? 'Precisionslandning' : (e.soft ? 'Mjuk landning' : e.hard ? 'Hård landning' : 'Landad'), 1800);
      }
      if (e.type === 'crash') {
        sound.thump(1.6);
        if (LANDING_WHY[e.why]) { toast(LANDING_WHY[e.why], 3400); fx.why = true; }
        const water = e.kind === 'water';
        for (let i = 0; i < 60; i++) {
          particles.emit(e.where, new THREE.Vector3((Math.random() - 0.5) * 24, Math.random() * 14, (Math.random() - 0.5) * 24).addScaledVector(flight.vel, 0.2),
            water ? { color: '#ffffff', alpha: 0.7, size: 2, grow: 8, life: 1.6 } : { color: '#c98d5e', alpha: 0.6, size: 4, grow: 16, life: 3 });
        }
      }
    }
  }
}
