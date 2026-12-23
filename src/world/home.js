// Hemmabasen: en gräsplan med landningsbana i ravinen, mellan floden och klippväggen.
// Rena funktioner utan beroenden. Marken, färgen och växterna (arbetstrådarna) och
// spelreglerna (huvudtråden) räknar på samma plats.
//
// Basens egna mått: u är meter åt höger om banan, v är meter framåt i startriktningen.
export const HOME = {
  x: -164.5, z: -400, y: 5.6, // banans mitt och markens höjd
  heading: 0.49,
  half: 185,  // halva banans längd
  width: 11,  // halva banans bredd
  start: -150, // här står planet, v-led
  hangar: { u: -40, v: -98 }, // hangarportens mitt
};
const S = Math.sin(HOME.heading), C = Math.cos(HOME.heading);

export function toHome(x, z, out = {}) {
  const dx = x - HOME.x, dz = z - HOME.z;
  out.u = dx * C - dz * S;
  out.v = -dx * S - dz * C;
  return out;
}
export const fromHome = (u, v) => ({ x: HOME.x + u * C - v * S, z: HOME.z - u * S - v * C });

const _p = { u: 0, v: 0 };
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
// Avstånd till en ruta med mitten (cu, cv) och halvmåtten (a, b), 0 inuti
const boxDist = (u, v, cu, cv, a, b) => Math.hypot(Math.max(0, Math.abs(u - cu) - a), Math.max(0, Math.abs(v - cv) - b));
const stripDist = (u, v) => boxDist(u, v, 0, 0, HOME.width + 5, HOME.half + 14);
const yardDist = (u, v) => boxDist(u, v, -36, -98, 30, 38);

// Hur mycket marken jämnas ut till basens höjd, 0 till 1
export function homeInfluence(x, z) {
  if (Math.abs(x - HOME.x) > 260 || Math.abs(z - HOME.z) > 260) return 0;
  const { u, v } = toHome(x, z, _p);
  return Math.max(1 - smooth(2, 30, stripDist(u, v)), 1 - smooth(2, 24, yardDist(u, v)));
}

// Ytor som ska vara fria från buskar, träd och stenar
export function homeClear(x, z) {
  if (Math.abs(x - HOME.x) > 260 || Math.abs(z - HOME.z) > 260) return false;
  const { u, v } = toHome(x, z, _p);
  return stripDist(u, v) < 5 || yardDist(u, v) < 3;
}

// Står planet på basens mark?
export function atHome(x, z) {
  const { u, v } = toHome(x, z, _p);
  return stripDist(u, v) < 8 || yardDist(u, v) < 4;
}

export function homeStart() {
  return { ...fromHome(0, HOME.start), y: HOME.y, heading: HOME.heading, speed: 0, parked: true };
}
