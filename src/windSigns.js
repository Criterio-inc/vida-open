// Vindens synliga tecken: dammvirvlar vid termik, sanddrev i hård vind och små tips första gången.
import * as THREE from 'three';
import { height, WATER_LEVEL } from './world/heightfield.js';

export function createWindSigns({ flight, wind, particles, toast }) {
  const seen = { thermal: false, sink: false, lee: false };
  let devilT = 0;
  return function airEffects(dt) {
    if (!dt) return;
    devilT += dt;
    const p = flight.pos;
    // Dammvirvlar vid foten av termikblåsor i låg öken
    for (const th of wind.thermals) {
      if (!th.sand || th.w < 3 || th.life < 0.12 || th.life > 0.85) continue;
      const dx = th.x - p.x, dz = th.z - p.z;
      if (dx * dx + dz * dz > 1800 * 1800) continue;
      if (Math.random() > dt * 40) continue;
      const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 5;
      const y = height(th.x, th.z) + Math.random() * 6;
      const pos = new THREE.Vector3(th.x + Math.cos(a) * r, y, th.z + Math.sin(a) * r);
      const v = new THREE.Vector3(-Math.sin(a) * 7, 8 + Math.random() * 7, Math.cos(a) * 7).addScaledVector(wind.base, 0.6);
      particles.emit(pos, v, { color: '#9c7552', alpha: 0.55, size: 3, grow: 10, life: 6, drag: 0.15 });
    }
    // Sanddrev längs marken när det blåser
    const ws = Math.hypot(flight.wind.x, flight.wind.z);
    if (ws > 7 && flight.agl < 40 && Math.random() < dt * (ws - 6) * 3) {
      const pos = p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 120, 0, (Math.random() - 0.5) * 120));
      pos.y = height(pos.x, pos.z) + 0.6;
      if (pos.y > WATER_LEVEL + 1) particles.emit(pos, flight.wind.clone().setY(0.3).multiplyScalar(1.2), { color: '#e4c49a', alpha: 0.22, size: 2, grow: 7, life: 3, drag: 0.1 });
    }
    // Diskreta tips första gången man möter luftens krafter
    const air = flight.air;
    if (!seen.thermal && air.lift > 2.2 && !flight.onGround) { seen.thermal = true; toast('Termik · cirkla för att stiga', 3200); }
    else if (!seen.sink && air.slope < -3 && !flight.onGround) { seen.sink = true; toast('Fallvind', 2200); }
    else if (!seen.lee && air.lee > 0.7 && air.turb > 3 && !flight.onGround) { seen.lee = true; toast('Turbulens i lä', 2200); }
  };
}
