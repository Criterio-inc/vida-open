// De fem frivilliga flygningarna: vart man ska och vad som ger brons, silver och guld.
// Bara data och rena funktioner, så att allt går att prova i node.
import { HOME, fromHome } from '../world/home.js';
import { riverX, WATER_LEVEL } from '../world/heightfield.js';
import { archesNear } from '../world/arches.js';
import { sitesNear } from '../world/towns.js';
import { townName } from '../names.js';

// Ringarna längs floden, från basen och ut till havet
function riverRings() {
  const out = [];
  for (let k = 0; k < 10; k++) {
    const z = HOME.z - 640 - k * 262, dx = riverX(z - 6) - riverX(z + 6), l = Math.hypot(dx, 12);
    out.push({ type: 'ring', x: riverX(z), z, y: WATER_LEVEL + 21 + 7 * Math.sin(k * 1.4), dir: [dx / l, -12 / l], r: 14 });
  }
  return out;
}
const arch = (id) => {
  const a = archesNear(HOME.x, HOME.z, 4000).find((q) => q.id === id);
  return { type: 'arch', arch: a, name: a.name, x: a.x, z: a.z, y: a.base + a.rise * 0.45, dir: [-Math.sin(a.angle), Math.cos(a.angle)], r: Math.min(a.span / 2 - a.thick, (a.rise - a.thick) * 0.52) };
};
function mail() {
  const s = sitesNear(HOME.x, HOME.z, 4000).find((q) => q.id === '-1:0');
  return { type: 'drop', name: townName(s).name, x: s.x, z: s.z, y: s.base + 45, r: 150, ceiling: s.base + 90 };
}
const HOME_GOAL = { type: 'land', name: 'Hemmabasen', x: HOME.x, z: HOME.z, y: HOME.y };

// limits: guld, silver, brons. better: 'low' när ett litet tal är bra.
export const MEDALS = ['guld', 'silver', 'brons'];
let made = null;
export function flights() {
  if (made) return made;
  const post = mail(), air = fromHome(420, -1850);
  return (made = [
    { id: 'floden', name: 'Ut till havet', line: 'Tio ringar längs floden. En missad ring kostar tre sekunder.', unit: 's', better: 'low', clock: 'goal', limits: [50, 58, 72], goals: riverRings(), hint: 'Klockan startar i första ringen' },
    { id: 'valven', name: 'Valvrundan', line: 'Genom Skymningsbron, vidare till Glödvalvet och tillbaka samma väg.', unit: 's', better: 'low', clock: 'liftoff', limits: [100, 130, 180], goals: [arch('a0:-1'), arch('a0:-2'), arch('a0:-1')], hint: 'Klockan startar när du lyfter' },
    { id: 'posten', name: 'Posten', line: `Släpp postsäcken lågt över ${post.name} och landa hemma igen.`, unit: 's', better: 'low', clock: 'liftoff', limits: [115, 140, 185], goals: [post, HOME_GOAL], hint: 'Klockan startar när du lyfter' },
    { id: 'ytan', name: 'Nära ytan', line: 'Flyg under åtta meter över vattnet så länge du kan. Du har en minut.', unit: 'low', better: 'high', clock: 'low', limits: [46, 34, 20], seconds: 60, goals: [{ type: 'low', name: 'Floden', x: riverX(HOME.z - 330), z: HOME.z - 330, y: WATER_LEVEL + 5, below: 8 }], hint: 'Klockan startar när du är nere vid vattnet' },
    { id: 'tyst', name: 'Tyst hem', line: 'Motorn är av. Glid hem och sätt hjulen så nära ringen på banan som möjligt.', unit: 'm', better: 'low', clock: 'now', limits: [20, 50, 110], engineOff: true, start: { x: air.x, z: air.z, y: 350, heading: HOME.heading + 0.25, speed: 46 }, goals: [{ ...HOME_GOAL, mark: true }], hint: 'Motorn är av, glid hem till banan' },
  ]);
}

// 'guld', 'silver', 'brons' eller null
export function medalFor(f, value) {
  const i = f.limits.findIndex((l) => (f.better === 'low' ? value <= l : value >= l));
  return i < 0 ? null : MEDALS[i];
}
export const isBetter = (f, value, best) => best == null || (f.better === 'low' ? value < best : value > best);

export function show(f, v) {
  if (f.unit === 'm') return `${Math.round(v)} m`;
  if (v >= 60) return `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`;
  return `${v.toFixed(1).replace('.', ',')} s`;
}
// Gränserna på tavlan är jämna tal
export const showLimit = (f, v) => (v < 60 ? `${v} ${f.unit === 'm' ? 'm' : 's'}` : f.unit === 'm' ? `${v} m` : show(f, v));
