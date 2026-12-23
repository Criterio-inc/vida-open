// Rivalen: vägen genom de tre flygningarna på tid och hur fort den går. Rena funktioner utan grafik.
import * as THREE from 'three';
import { HOME, fromHome, toHome } from '../world/home.js';
import { height, riverX, WATER_LEVEL } from '../world/heightfield.js';

export const RIVAL = 'Signe';
// Rivalens tid beror på din medalj: ingen eller brons, silver, guld
const TEMPO = { floden: [66, 56, 49], valven: [150, 124, 98], posten: [165, 135, 113] };
export const rivalTime = (id, medal) => TEMPO[id]?.[{ brons: 1, silver: 2, guld: 2 }[medal] ?? 0] ?? null;

const GAP = 10; // meter mellan punkterna
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const home = (u, v, y) => { const p = fromHome(u, v); return V(p.x, y, p.z); };
const along = (g, k) => V(g.x + g.dir[0] * k, g.y, g.z + g.dir[1] * k);

// Punkterna vägen går genom, och hur långt den fortsätter efter målet
function corners(def) {
  const g = def.goals;
  if (def.id === 'floden') {
    const out = [along(g[0], -60)];
    // Mitt i floden mellan ringarna, rakt genom dem
    for (let z = g[0].z; z > g.at(-1).z - 1; z -= 65.5) { const k = (g[0].z - z) / 262, a = g[Math.floor(k)], b = g[Math.min(g.length - 1, Math.floor(k) + 1)]; out.push(V(riverX(z), a.y + (b.y - a.y) * (k % 1), z)); }
    return [...out, along(g.at(-1), 250).setY(45), along(g.at(-1), 900).setY(150)];
  }
  if (def.id === 'valven') return [
    home(-8, 30, 9), home(-4, 330, 50), along(g[0], -620).setY(110), along(g[0], -260), along(g[0], 0), along(g[0], 260),
    V(g[1].x + 420, 110, g[1].z + 520), V(g[1].x + 700, 100, g[1].z + 60), along(g[1], -250), along(g[1], 0), along(g[1], 280),
    V(g[1].x - 760, 100, g[1].z + 420), along(g[2], 330), along(g[2], 0), along(g[2], -300), along(g[2], -1000).setY(150),
  ];
  return [
    home(-8, 30, 9), home(-10, 330, 60), V(-900, 130, -640), V(g[0].x + 380, 110, g[0].z - 420), V(g[0].x, g[0].y + 15, g[0].z), V(g[0].x - 60, 120, g[0].z + 500), V(-1100, 150, 1720), V(-150, 170, 1800),
    home(0, -1750, 160), home(0, -1200, 120), home(0, -600, 66), home(0, -60, HOME.y + 1.75), home(0, 60, HOME.y + 1.75),
  ];
}

const made = new Map();
// { pts, bank, goals, end, length }: punkter var tionde meter. goals är meter längs vägen till varje mål.
export function rivalPath(def) {
  if (made.has(def.id)) return made.get(def.id);
  const curve = new THREE.CatmullRomCurve3(corners(def), false, 'centripetal');
  curve.arcLengthDivisions = 900;
  const length = curve.getLength(), n = Math.round(length / GAP), pts = curve.getSpacedPoints(n), river = def.id === 'floden';
  // Över marken med god marginal, utom i valven och vid landningen
  const near = (p, g, r) => Math.hypot(p.x - g.x, p.z - g.z) < r;
  const free = pts.map((p, i) => (def.goals.some((g) => g.arch && near(p, g, 70)) || (def.id === 'posten' && i > n / 2 && toHome(p.x, p.z).v > -900)));
  const want = pts.map((p, i) => {
    if (free[i] || i < 32 && !river) return p.y;
    let top = WATER_LEVEL;
    for (const d of [-9, 0, 9]) top = Math.max(top, height(p.x + d, p.z), height(p.x, p.z + d));
    return Math.max(p.y, top + (river ? 9 : 24));
  });
  const slope = GAP * 0.32;
  for (let i = 1; i <= n; i++) if (!free[i]) want[i] = Math.max(want[i], want[i - 1] - slope);
  for (let i = n - 1; i >= 0; i--) if (!free[i]) want[i] = Math.max(want[i], want[i + 1] - slope);
  const wide = river ? 2 : 7;
  pts.forEach((p, i) => { if (free[i]) return; let s = 0, c = 0; for (let k = -wide; k <= wide; k++) { const q = want[i + k]; if (q !== undefined) { s += q; c++; } } p.y = s / c; });
  // Lutningen i svängarna, utjämnad
  const turn = pts.map((p, i) => { const a = pts[Math.max(0, i - 3)], b = pts[Math.min(n, i + 3)]; let d = Math.atan2(b.x - p.x, -(b.z - p.z)) - Math.atan2(p.x - a.x, -(p.z - a.z)); d = Math.atan2(Math.sin(d), Math.cos(d)); return i < 3 || i > n - 3 ? 0 : d / (3 * GAP); });
  const bank = turn.map((_, i) => { let s = 0; for (let k = -5; k <= 5; k++) s += turn[i + k] || 0; return THREE.MathUtils.clamp(Math.atan((s / 11) * 46 * 46 / 9.81), -1.05, 1.05); });
  let from = 0;
  const goals = def.goals.map((g) => {
    let best = from, d = Infinity;
    const land = g.type === 'land', q = land ? home(0, -60, 0) : g;
    for (let i = from; i <= n; i++) { const e = Math.hypot(pts[i].x - q.x, pts[i].z - q.z); if (e < d) { d = e; best = i; } else if (d < 60 && e > d + 200) break; }
    from = best + 1;
    return best * GAP * (length / (n * GAP));
  });
  // from: där klockan startar, första ringen eller strax efter att hjulen lättat
  const path = { pts, bank, goals, from: river ? goals[0] : 40, end: goals.at(-1), length, step: length / n };
  made.set(def.id, path);
  return path;
}

// Läget s meter in på vägen
export function onPath(path, s, out) {
  const k = THREE.MathUtils.clamp(s / path.step, 0, path.pts.length - 1.001), i = Math.floor(k), f = k - i, a = path.pts[i], b = path.pts[i + 1];
  out.pos.lerpVectors(a, b, f);
  const c = path.pts[Math.max(0, i - 1)], d = path.pts[Math.min(path.pts.length - 1, i + 2)];
  out.dir.set(b.x - c.x, b.y - c.y, b.z - c.z).normalize().lerp(_d.set(d.x - a.x, d.y - a.y, d.z - a.z).normalize(), f).normalize();
  out.bank = path.bank[i] + (path.bank[i + 1] - path.bank[i]) * f;
  return out;
}
const _d = new THREE.Vector3();

// Sekunder kvar till rivalen vid mål nummer index. Positivt: du är före.
export const lead = (path, time, index, mine) => ((path.goals[index] - path.from) / (path.end - path.from)) * time - mine;
