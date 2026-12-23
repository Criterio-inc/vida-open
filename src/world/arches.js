// Naturliga valv: fristående stenvalv och stenbroar över ravinen.
// Placeras deterministiskt per cell, byggs som en böjd sten-tub med
// kollisionslådor längs bågen och en öppning man kan flyga igenom.
import * as THREE from 'three';
import { matt } from '../matt.js';
import { height, riverX, biomeWeights, oceanMask, distToRiver, WATER_LEVEL } from './heightfield.js';
import { townInfluence } from './towns.js';

export const ARCH_CELL = 1900;

function hash3(i, j, k) {
  let h = (i * 374761393 + j * 668265263 + k * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const NAME_A = ['Sol', 'Vind', 'Sten', 'Himla', 'Ockra', 'Rost', 'Måne', 'Örn', 'Eld', 'Stilla', 'Dimm', 'Grynings', 'Skymnings', 'Glöd', 'Tyst', 'Salt', 'Falk', 'Ljus', 'Kvälls', 'Morgon', 'Silver', 'Koppar'];
const NAME_B = ['valvet', 'porten', 'ögat', 'bågen', 'bron', 'grinden', 'fönstret', 'kronan'];
function archName(i, j, k) {
  // Blanda cellindexen ordentligt så att grannar inte får liknande namn
  let h = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k + 1, 83492791)) >>> 0;
  const r = () => { h = (h + 0x6d2b79f5) >>> 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const a = NAME_A[Math.floor(r() * NAME_A.length)];
  let b = NAME_B[Math.floor(r() * NAME_B.length)];
  if (a.slice(-1) === b[0]) b = b.slice(1);
  return a + b;
}

const cache = new Map();
const _w = {}, _t = { w: 0, site: null };

// Fristående valv i cell (i, j)
function groundArch(i, j) {
  if (hash3(i, j, 1) > 0.6) return null;
  const x = (i + 0.15 + 0.7 * hash3(i, j, 2)) * ARCH_CELL;
  const z = (j + 0.15 + 0.7 * hash3(i, j, 3)) * ARCH_CELL;
  const w = biomeWeights(x, z, _w);
  const rocky = w.desert + w.mountain * 0.9 + w.dunes * 0.4 + w.steppe * 0.35;
  if (hash3(i, j, 4) > rocky) return null;
  if (oceanMask(x, z) > 0.2 || distToRiver(x, z) < 260 || townInfluence(x, z, _t).w > 0) return null;
  const span = 38 + 50 * hash3(i, j, 5);
  const rise = span * (0.55 + 0.5 * hash3(i, j, 6));
  const angle = hash3(i, j, 7) * Math.PI;
  const c = Math.cos(angle), s = Math.sin(angle);
  const hL = height(x - c * span / 2, z - s * span / 2), hR = height(x + c * span / 2, z + s * span / 2);
  const base = Math.min(hL, hR, height(x, z)) - 2;
  if (base < WATER_LEVEL + 1) return null;
  return {
    id: `a${i}:${j}`, kind: 'ground', name: archName(i, j, 0), x, z, angle, span, rise, base,
    thick: 7 + 6 * hash3(i, j, 8), depth: 15 + 14 * hash3(i, j, 9),
    grey: w.mountain > 0.5, legs: Math.max(hL, hR) - base + 6,
  };
}

// Stenbro över ravinen vid z-cell k
function canyonArch(k) {
  if (hash3(k, 77, 1) > 0.45) return null;
  const z = (k + 0.5) * ARCH_CELL;
  const x = riverX(z);
  const w = biomeWeights(x, z, _w);
  if (w.desert < 0.6 || townInfluence(x, z, _t).w > 0) return null;
  // Tvärs floden
  const dzr = riverX(z + 1) - riverX(z);
  let ax = 1, az = -dzr; const al = Math.hypot(ax, az); ax /= al; az /= al;
  // Hitta kanterna: där marken slutar stiga
  const rim = (sgn) => {
    let best = 0, bestD = 0;
    for (let d = 30; d < 700; d += 8) {
      const h = height(x + ax * d * sgn, z + az * d * sgn);
      if (h > best + 0.5) { best = h; bestD = d; } else if (d - bestD > 60) break;
    }
    return { h: best, d: bestD };
  };
  const L = rim(-1), R = rim(1);
  if (L.h < 40 || R.h < 40) return null;
  const span = L.d + R.d;
  const cx = x + ax * (R.d - L.d) / 2, cz = z + az * (R.d - L.d) / 2;
  const base = Math.min(L.h, R.h) - 6;
  return {
    id: `c${k}`, kind: 'canyon', name: archName(k, 77, 1).replace('valvet', 'bron'), x: cx, z: cz,
    angle: Math.atan2(az, ax), span, rise: 18 + 16 * hash3(k, 77, 3), base,
    thick: 9, depth: 22 + 10 * hash3(k, 77, 4), grey: false, legs: 10, under: true,
  };
}

export function archesNear(x, z, radius) {
  const list = [];
  const n = Math.ceil(radius / ARCH_CELL) + 1;
  const ci = Math.floor(x / ARCH_CELL), cj = Math.floor(z / ARCH_CELL);
  for (let dj = -n; dj <= n; dj++) {
    for (let di = -n; di <= n; di++) {
      const key = `g${ci + di}:${cj + dj}`;
      if (!cache.has(key)) cache.set(key, groundArch(ci + di, cj + dj));
      const a = cache.get(key);
      if (a && Math.hypot(a.x - x, a.z - z) < radius) list.push(a);
    }
    const k = cj + dj;
    const key = `c${k}`;
    if (!cache.has(key)) cache.set(key, canyonArch(k));
    const a = cache.get(key);
    if (a && Math.hypot(a.x - x, a.z - z) < radius) list.push(a);
  }
  return list;
}

// Bågens mittlinje: u längs spannet, y uppåt. Ben fortsätter ned i marken.
function archCurve(a, t) {
  const A = a.span / 2, B = a.rise;
  if (t < 0) return { u: -A, y: t * a.legs };
  if (t > Math.PI) return { u: A, y: -(t - Math.PI) * a.legs };
  return { u: -A * Math.cos(t), y: B * Math.sin(t) };
}

// Valvets öppning i lokala koordinater (för att känna av genomflygning)
export function insideOpening(a, u, y) {
  const A = a.span / 2 - a.thick * 0.9, B = a.rise - a.thick * 0.7;
  if (y < (a.under ? -400 : 0.5)) return false;
  if (a.under && y < 0) return Math.abs(u) < A;
  return (u * u) / (A * A) + (y * y) / (B * B) < 1;
}

export function toArchLocal(a, x, z) {
  const c = Math.cos(a.angle), s = Math.sin(a.angle);
  const dx = x - a.x, dz = z - a.z;
  return { u: dx * c + dz * s, v: -dx * s + dz * c };
}

export function buildArchMesh(a) {
  const T = 48, R = 9;
  const pos = [], col = [], idx = [];
  const red = [new THREE.Color('#c24a26'), new THREE.Color('#d6653a'), new THREE.Color('#a33b20'), new THREE.Color('#e3905f')];
  const grey = [new THREE.Color('#8a857c'), new THREE.Color('#6f6b65'), new THREE.Color('#9a958c'), new THREE.Color('#5f5b56')];
  const pal = a.grey ? grey : red;
  const ts = [];
  for (let k = 0; k <= 4; k++) ts.push(-1 + k * 0.25);
  for (let k = 1; k < T; k++) ts.push((k / T) * Math.PI);
  for (let k = 0; k <= 4; k++) ts.push(Math.PI + k * 0.25);
  const c = new THREE.Color();
  ts.forEach((t, ti) => {
    const p = archCurve(a, t);
    const p2 = archCurve(a, t + 0.01);
    let tu = p2.u - p.u, ty = p2.y - p.y; const tl = Math.hypot(tu, ty) || 1; tu /= tl; ty /= tl;
    const nu = -ty, ny = tu; // normal i bågens plan
    const foot = 1 - Math.sin(Math.min(Math.PI, Math.max(0, t)));
    const rx = a.thick * (0.5 + 0.95 * Math.pow(foot, 1.6)), rv = a.depth * (0.5 + 0.35 * foot);
    for (let r = 0; r < R; r++) {
      const ph = (r / R) * Math.PI * 2;
      // Stenig yta: ojämn radie
      const bump = 1 + 0.18 * Math.sin(ph * 3 + t * 7 + a.span) + 0.12 * Math.sin(ph * 5 - t * 11);
      const u = p.u + nu * Math.cos(ph) * rx * bump;
      const y = p.y + ny * Math.cos(ph) * rx * bump;
      const v = Math.sin(ph) * rv * bump;
      pos.push(u, y, v);
      const band = Math.floor((y + a.base) / 3.2) % 4;
      c.copy(pal[(band + 4) % 4]).lerp(pal[(ti + r) % 4], 0.15);
      col.push(c.r, c.g, c.b);
    }
  });
  const rings = ts.length;
  for (let i = 0; i < rings - 1; i++) {
    for (let r = 0; r < R; r++) {
      const a0 = i * R + r, a1 = i * R + ((r + 1) % R), b0 = a0 + R, b1 = a1 + R;
      idx.push(a0, b0, a1, a1, b0, b1);
    }
  }
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo = geo.toNonIndexed();
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, matt({ vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.DoubleSide }));
  mesh.position.set(a.x, a.base, a.z);
  mesh.rotation.y = -a.angle;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Kollisionslådor längs bågen: [x, z, hw, hd, vinkel, y0, y1]
export function archColliders(a) {
  const out = [];
  const N = 14;
  const c = Math.cos(a.angle), s = Math.sin(a.angle);
  for (let k = 0; k < N; k++) {
    const t0 = (k / N) * Math.PI, t1 = ((k + 1) / N) * Math.PI;
    const p0 = archCurve(a, t0), p1 = archCurve(a, t1);
    const foot = 1 - Math.sin((t0 + t1) / 2);
    const rx = a.thick * (0.5 + 0.95 * Math.pow(foot, 1.6)) * 0.85;
    const um = (p0.u + p1.u) / 2;
    const hw = Math.abs(p1.u - p0.u) / 2 + rx * 0.6;
    let y0 = Math.min(p0.y, p1.y) - rx, y1 = Math.max(p0.y, p1.y) + rx;
    if (k === 0 || k === N - 1) y0 = -a.legs;
    out.push(a.x + um * c, a.z + um * s, hw, a.depth * 0.45, a.angle, a.base + y0, a.base + y1);
  }
  return new Float32Array(out);
}
