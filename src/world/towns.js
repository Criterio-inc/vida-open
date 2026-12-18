// Bosättningar: var de ligger, hur marken jämnas ut och hur husen läggs ut.
// Allt är rena funktioner av världskoordinater så att arbetstrådarna (som bygger
// husen) och huvudtråden (som behöver kollisioner) får exakt samma stad.
import { baseHeight, height, riverX, distToRiver, biomeWeights, oceanMask, WATER_LEVEL } from './heightfield.js';

export const SITE_CELL = 3400;

function hash3(i, j, k) {
  let h = (i * 374761393 + j * 668265263 + k * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

const RADIUS = { village: 170, town: 340, city: 640 };
const siteCache = new Map();
const _bw = {};

// Platsen i cell (i, j), eller null. Cachas.
export function siteAt(i, j) {
  const key = i * 100003 + j;
  if (siteCache.has(key)) return siteCache.get(key);
  const site = makeSite(i, j);
  siteCache.set(key, site);
  return site;
}

function makeSite(i, j) {
  if (hash3(i, j, 1) > 0.62) return null;
  let x = (i + 0.2 + 0.6 * hash3(i, j, 2)) * SITE_CELL;
  let z = (j + 0.2 + 0.6 * hash3(i, j, 3)) * SITE_CELL;
  if (Math.hypot(x, z + 600) < 1900) return null; // inte på startplatsen (0, −600)
  const roll = hash3(i, j, 4);
  let kind = roll < 0.12 ? 'city' : roll < 0.5 ? 'town' : 'village';

  // Vid kusten? Sök strandlinjen längs havsfältets lutning.
  let coastal = false, seaX = 0, seaZ = 0, river = false;
  const om = oceanMask(x, z);
  if (om > 0.01 && om < 0.98) {
    const e = 40;
    let gx = oceanMask(x + e, z) - oceanMask(x - e, z), gz = oceanMask(x, z + e) - oceanMask(x, z - e);
    const gl = Math.hypot(gx, gz);
    if (gl > 1e-6) {
      gx /= gl; gz /= gl;
      // Hitta där marken möter vattnet längs riktningen mot havet
      let lo = -2500, hi = 2500, found = false;
      if (baseHeight(x + gx * lo, z + gz * lo) > WATER_LEVEL && baseHeight(x + gx * hi, z + gz * hi) < WATER_LEVEL) {
        for (let k = 0; k < 18; k++) {
          const mid = (lo + hi) / 2;
          if (baseHeight(x + gx * mid, z + gz * mid) > WATER_LEVEL) lo = mid; else hi = mid;
        }
        found = true;
      }
      if (found) {
        coastal = true; seaX = gx; seaZ = gz;
        if (kind === 'village' && hash3(i, j, 5) < 0.6) kind = 'town';
        const R = RADIUS[kind];
        x = x + gx * lo - gx * R * 0.6;
        z = z + gz * lo - gz * R * 0.6;
      }
    }
  }
  if (!coastal && om > 0.3) return null;

  const bw = biomeWeights(x, z, _bw);
  if (!coastal && bw.mountain > 0.6) { if (hash3(i, j, 6) > 0.35) return null; kind = 'village'; }
  if (!coastal && bw.dunes > 0.6) { if (hash3(i, j, 7) > 0.3) return null; kind = 'village'; }

  // Vid floden: lägg orten över floden och bygg en bro
  if (!coastal && distToRiver(x, z) < 1400) {
    x = riverX(z);
    river = true;
  }

  const R = RADIUS[kind];
  let base;
  if (coastal) base = WATER_LEVEL + 3.2;
  else if (river) {
    const across = R * 0.55;
    base = Math.max(WATER_LEVEL + 4, (baseHeight(x - across, z) + baseHeight(x + across, z)) / 2);
  } else base = Math.max(WATER_LEVEL + 3, baseHeight(x, z));
  if (base > 520) kind = 'village';

  let style;
  const top = Math.max(bw.desert + bw.dunes, bw.steppe, bw.forest, bw.mountain);
  if (top === bw.forest) style = 'nordic';
  else if (top === bw.steppe) style = 'farm';
  else if (top === bw.mountain) style = 'alpine';
  else style = 'adobe';

  let angle = hash3(i, j, 9) * Math.PI / 2;
  if (river) angle = Math.atan2(1, riverX(z + 1) - riverX(z)) + Math.PI / 2; // gator längs floden
  if (coastal) angle = Math.atan2(seaZ, seaX);

  return {
    id: `${i}:${j}`, i, j, x, z, kind, R: RADIUS[kind], base, style, angle, river, coastal, seaX, seaZ,
    B: kind === 'city' ? 72 : 56, S: kind === 'city' ? 14 : 11,
    seed: (hash3(i, j, 10) * 2147483646) | 0,
  };
}

// Hur mycket orten påverkar marken i (x, z): 0..1 och vilken ort.
export function townInfluence(x, z, out = { w: 0, site: null }) {
  out.w = 0; out.site = null;
  const ci = Math.floor(x / SITE_CELL), cj = Math.floor(z / SITE_CELL);
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const s = siteAt(ci + di, cj + dj);
      if (!s) continue;
      const dx = x - s.x, dz = z - s.z;
      const reach = s.R * 1.4;
      if (dx * dx + dz * dz > reach * reach) continue;
      const d = Math.sqrt(dx * dx + dz * dz);
      const w = smooth(s.R * 1.4, s.R * 0.98, d);
      if (w > out.w) { out.w = w; out.site = s; }
    }
  }
  return out;
}

// Alla orter vars centrum ligger inom radien från (x, z)
export function sitesNear(x, z, radius) {
  const list = [];
  const n = Math.ceil(radius / SITE_CELL) + 1;
  const ci = Math.floor(x / SITE_CELL), cj = Math.floor(z / SITE_CELL);
  for (let dj = -n; dj <= n; dj++) for (let di = -n; di <= n; di++) {
    const s = siteAt(ci + di, cj + dj);
    if (s && Math.hypot(s.x - x, s.z - z) < radius) list.push(s);
  }
  return list;
}

// Lokala koordinater: u längs gatorna, v tvärs
export function toLocal(site, x, z) {
  const c = Math.cos(site.angle), s = Math.sin(site.angle);
  const dx = x - site.x, dz = z - site.z;
  return { u: dx * c + dz * s, v: -dx * s + dz * c };
}
function toWorld(site, u, v) {
  const c = Math.cos(site.angle), s = Math.sin(site.angle);
  return { x: site.x + u * c - v * s, z: site.z + u * s + v * c };
}

// Är (x, z) på en gata? Används för markfärgen.
export function streetAt(site, x, z) {
  const { u, v } = toLocal(site, x, z);
  if (site.kind === 'village') {
    return Math.abs(v) < 4.5 || (Math.abs(u) < 3.5 && Math.abs(v) < site.R * 0.6);
  }
  // Kvarteren ligger så att en gata går längs v = 0 (där bron landar)
  const B = site.B, half = site.S / 2;
  const mu = (((u + B / 2) % B) + B) % B, mv = ((v % B) + B) % B;
  return Math.min(mu, B - mu) < half || Math.min(mv, B - mv) < half;
}

// ---------- Färger ----------
const PAL = {
  nordic: { walls: [0x8e2a1e, 0x9a3324, 0xd8b24a, 0xece6d8, 0x8e2a1e, 0x6d7f5a], roofs: [0x3a3936, 0x8c3b2a, 0x2f3b3a], gable: 0.9 },
  farm: { walls: [0xebe4d4, 0xe2d6bb, 0xd8c7a3, 0xf2eee4], roofs: [0xb5532f, 0xa4482a, 0x8a7a6a], gable: 0.8 },
  alpine: { walls: [0xeeeae2, 0x8a5a3a, 0x7a4d33, 0xe4ded2], roofs: [0x3e3b38, 0x4a4542], gable: 1 },
  adobe: { walls: [0xd9b48a, 0xc99a6b, 0xe6c9a0, 0xd4a679, 0xefdcc0], roofs: [0xb07a4f], gable: 0.05 },
  modern: { walls: [0xb9b6ae, 0x6f8796, 0xcbb594, 0x4c5258, 0x8fa3ad, 0xd8d4cc, 0x3f5566], roofs: [0x55524f] },
};

// ---------- Utläggning ----------
const layoutCache = new Map();

export function layoutTown(site) {
  if (layoutCache.has(site.id)) return layoutCache.get(site.id);
  const rnd = mulberry32(site.seed);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const inst = { wall: [], roof: [], plain: [], hull: [], dome: [], spire: [], cyl: [], lamp: [] };
  const colliders = [];
  const rotY = -site.angle;

  // Lägg till en låda i lokala koordinater (u, v), botten på y0
  const box = (cat, u, v, y0, w, h, d, color, collide = true, extraRot = 0) => {
    const p = toWorld(site, u, v);
    inst[cat].push([p.x, y0, p.z, w, h, d, rotY - extraRot, color]);
    if (collide) colliders.push([p.x, p.z, w / 2, d / 2, site.angle + extraRot, y0, y0 + h]);
  };
  const groundAt = (u, v) => { const p = toWorld(site, u, v); return height(p.x, p.z); };

  const pal = PAL[site.style];
  const R = site.R;

  const building = (u, v, w, d, floors, palette, gable) => {
    const y0 = groundAt(u, v) - 0.4;
    const h = floors * 3.3 + 0.4;
    box('wall', u, v, y0, w, h, d, pick(palette.walls));
    if (gable) {
      const rh = Math.min(w, d) * (site.style === 'alpine' ? 0.6 : 0.42);
      const along = w >= d;
      // Taknocken längs den längsta sidan
      box('roof', u, v, y0 + h, (along ? w : d) + 0.8, rh, (along ? d : w) + 0.8, pick(palette.roofs), false, along ? 0 : Math.PI / 2);
      const c = toWorld(site, u, v);
      colliders.push([c.x, c.z, w / 2, d / 2, site.angle, y0 + h, y0 + h + rh * 0.6]);
    }
    return { y0, top: y0 + h };
  };

  const inHarbor = (u) => site.coastal && u > R * 0.62;

  if (site.kind === 'village') {
    // Huvudgata längs u, hus på båda sidor, en tvärgata, kyrka i mitten
    const L = R * 0.85;
    for (let u = -L; u <= L; u += 17 + rnd() * 10) {
      for (const side of [-1, 1]) {
        if (rnd() < 0.18 || inHarbor(u) || Math.abs(u) < 17) continue;
        const v = side * (12 + rnd() * 5);
        const g = groundAt(u, v);
        if (g < site.base - 3 || g < WATER_LEVEL + 1.5) continue;
        const barn = site.style === 'farm' || site.style === 'nordic' ? rnd() < 0.15 && Math.abs(u) > L * 0.4 : false;
        if (barn) building(u, v + side * 6, 12 + rnd() * 6, 18 + rnd() * 6, 2, { walls: site.style === 'nordic' ? [0x8e2a1e] : [0x9a3a2a, 0x8a8a84], roofs: [0x3a3936] }, true);
        else building(u, v, 7 + rnd() * 4, 8 + rnd() * 4, 1 + (rnd() < 0.4 ? 1 : 0), pal, rnd() < pal.gable);
      }
    }
    for (let v = 22; v <= R * 0.55; v += 18 + rnd() * 8) {
      for (const sv of [-1, 1]) for (const side of [-1, 1]) {
        if (rnd() < 0.35) continue;
        const u = side * (11 + rnd() * 3);
        const g = groundAt(u, sv * v);
        if (g < site.base - 3 || g < WATER_LEVEL + 1.5) continue;
        building(u, sv * v, 7 + rnd() * 3, 8 + rnd() * 3, 1, pal, rnd() < pal.gable);
      }
    }
    landmarkChurch(0, -22);
  } else {
    const B = site.B, S = site.S;
    const n = Math.ceil(R / B);
    let tallest = null;
    for (let bi = -n; bi <= n; bi++) {
      for (let bj = -n; bj <= n; bj++) {
        const bu = bi * B, bv = (bj + 0.5) * B;
        const dist = Math.hypot(bu, bv);
        if (dist > R * 0.9 || inHarbor(bu)) continue;
        const gc = groundAt(bu, bv);
        if (gc < site.base - 3 || gc < WATER_LEVEL + 1.5) continue; // ravin, flod eller hav
        const t = dist / R;
        if (rnd() < 0.06 && t > 0.15) continue; // park eller torg
        const inner = B - S;
        const k = site.kind === 'city' && t < 0.4 && rnd() < 0.45 ? 1 : 2;
        const lot = inner / k;
        for (let li = 0; li < k; li++) for (let lj = 0; lj < k; lj++) {
          const u = bu - inner / 2 + lot * (li + 0.5), v = bv - inner / 2 + lot * (lj + 0.5);
          const g = groundAt(u, v);
          if (g < site.base - 3 || g < WATER_LEVEL + 1.5) continue;
          let w = lot * (0.7 + 0.24 * rnd()), d = lot * (0.7 + 0.24 * rnd());
          let floors, palette = pal, gable = false;
          if (site.kind === 'city') {
            palette = t < 0.6 || site.style === 'adobe' ? PAL.modern : pal;
            if (t < 0.32 && rnd() < 0.45) { floors = 14 + Math.floor(rnd() * 30 * (1 - t)); w *= 0.8; d *= 0.8; }
            else if (t < 0.6) floors = 4 + Math.floor(rnd() * 7);
            else { floors = 2 + Math.floor(rnd() * 3); gable = rnd() < pal.gable * 0.6; }
          } else {
            floors = t < 0.35 ? 2 + Math.floor(rnd() * 4) : 1 + Math.floor(rnd() * 2);
            gable = floors <= 3 && rnd() < pal.gable;
          }
          const b = building(u, v, w, d, floors, palette, gable);
          if (!tallest || b.top > tallest.top) tallest = { u, v, w, d, top: b.top };
        }
      }
    }
    // Landmärken
    if (site.kind === 'city' && tallest && tallest.top > 60) {
      box('plain', tallest.u, tallest.v, tallest.top, tallest.w * 0.4, 4, tallest.d * 0.4, 0x8b8f93);
      box('plain', tallest.u, tallest.v, tallest.top + 4, 0.8, 34, 0.8, 0xd04030);
      const tp = toWorld(site, tallest.u, tallest.v);
      inst.lamp.push([tp.x, tallest.top + 38, tp.z, 1.6, 1.6, 1.6, 0, 0xff5040]);
    }
    if (site.style === 'adobe') {
      const g = groundAt(0, 0);
      box('wall', 0, 0, g - 0.4, 26, 12, 26, 0xe8d2b0);
      inst.dome.push([site.x, g + 11.4, site.z, 22, 18, 22, rotY, 0xd9c29a]);
      colliders.push([site.x, site.z, 11, 11, site.angle, g + 11.4, g + 20]);
      box('wall', 18, 18, g - 0.4, 4, 34, 4, 0xe8d2b0);
    } else if (site.kind === 'town') landmarkChurch(B / 2, 0);
  }

  function landmarkChurch(u, v) {
    const g = groundAt(u, v);
    if (g < site.base - 3) return;
    const white = site.style === 'adobe' ? 0xe6d2b0 : 0xf0ece4;
    box('wall', u, v, g - 0.4, 20, 9, 11, white);
    box('roof', u, v, g + 8.6, 21, 6, 12, site.style === 'farm' ? 0xb5532f : 0x3a3936, false);
    box('wall', u - 12, v, g - 0.4, 5, 20, 5, white);
    const tp = toWorld(site, u - 12, v);
    inst.spire.push([tp.x, g + 19.6, tp.z, 5.6, 13, 5.6, rotY, 0x2f3836]);
    colliders.push([tp.x, tp.z, 2.5, 2.5, site.angle, g + 19.6, g + 30]);
  }

  // ---------- Bro över floden ----------
  if (site.river) {
    const dzr = riverX(site.z + 1) - riverX(site.z);
    let ax = 1, az = -dzr; const al = Math.hypot(ax, az); ax /= al; az /= al; // tvärs floden
    const rx = riverX(site.z), rz = site.z;
    const deckY = site.base + 1.2;
    const ext = (sgn) => {
      for (let t = 20; t < 900; t += 6) if (height(rx + ax * t * sgn, rz + az * t * sgn) >= deckY - 1.2) return t + 10;
      return 900;
    };
    const L1 = ext(-1), L2 = ext(1);
    const len = L1 + L2, mid = (L2 - L1) / 2;
    const cx = rx + ax * mid, cz = rz + az * mid;
    const bAngle = Math.atan2(az, ax);
    const city = site.kind === 'city';
    const steel = city ? 0xb0402c : 0xc9c4ba;
    const add = (cat, along, side, y0, w, h, d, color, collide = true) => {
      const px = cx + ax * along - az * side, pz = cz + az * along + ax * side;
      inst[cat].push([px, y0, pz, w, h, d, -bAngle, color]);
      if (collide) colliders.push([px, pz, w / 2, d / 2, bAngle, y0, y0 + h]);
    };
    add('plain', 0, 0, deckY - 2, len, 2, 15, 0xb9b4aa);
    add('plain', 0, 7.2, deckY, len, 1.1, 0.4, steel, false);
    add('plain', 0, -7.2, deckY, len, 1.1, 0.4, steel, false);
    for (let a = -len / 2 + 30; a < len / 2 - 20; a += 46) {
      const px = cx + ax * a, pz = cz + az * a;
      const gy = Math.max(height(px, pz), -2);
      if (deckY - 2 - gy > 4) add('plain', a, 0, gy - 1, 6, deckY - 1 - gy, 9, 0xa8a398);
    }
    if (city || len > 260) {
      for (const f of [-0.28, 0.28]) {
        for (const sd of [-8.5, 8.5]) add('plain', len * f, sd, deckY - 2, 3.5, 58, 3.5, steel);
        add('plain', len * f, 0, deckY + 50, 3, 3, 20, steel);
      }
    }
  }

  // ---------- Hamn ----------
  if (site.coastal) {
    const q = R * 0.98; // kajkant
    const qy = site.base;
    // Kajen
    box('plain', q - 14, 0, -14, 30, qy + 14, R * 1.5, 0x9c978d);
    // Pirer och fartyg
    const piers = site.kind === 'city' ? 5 : 3;
    for (let p = 0; p < piers; p++) {
      const v = (p - (piers - 1) / 2) * (R * 1.3 / piers);
      const plen = 90 + rnd() * 90;
      box('plain', q + plen / 2, v, -8, plen, qy - 0.4 + 8, 10, 0xa29d92);
      for (const side of [-1, 1]) {
        if (rnd() < 0.35) continue;
        const sl = 40 + rnd() * 55, beam = 9 + rnd() * 7;
        const su = q + 12 + sl / 2 + rnd() * Math.max(0, plen - sl - 14);
        const sv = v + side * (5 + beam / 2 + 2.5);
        const hullColor = pick([0x2b3a55, 0x7a2a22, 0x2a2d30, 0x2f5a4a, 0xe9e5dc]);
        box('hull', su, sv, WATER_LEVEL - 4, sl, 8, beam, hullColor);
        box('wall', su - sl * 0.32, sv, WATER_LEVEL + 4, sl * 0.18, 8, beam * 0.8, 0xf2efe8);
        if (sl > 70) for (let c = 0; c < 4; c++) box('plain', su - sl * 0.15 + c * sl * 0.13, sv, WATER_LEVEL + 4, sl * 0.11, 5, beam * 0.85, pick([0xc0472e, 0x2f6aa0, 0xd9a43a, 0x4f7d4a]));
      }
    }
    // Kranar längs kajen
    const cranes = site.kind === 'city' ? 5 : 2;
    for (let c = 0; c < cranes; c++) {
      const v = (c - (cranes - 1) / 2) * 45 + (rnd() - 0.5) * 10;
      const col = pick([0xe0a12f, 0xd5552e, 0x3b6ea8]);
      box('plain', q - 6, v - 4, qy, 2, 34, 2, col);
      box('plain', q - 6, v + 4, qy, 2, 34, 2, col);
      box('plain', q - 6, v, qy + 34, 4, 6, 10, col);
      box('plain', q + 14, v, qy + 37, 46, 2.2, 2.2, col);
    }
    // Magasin bakom kajen
    for (let k = -2; k <= 2; k++) {
      if (rnd() < 0.25) continue;
      box('wall', q - 48, k * 52, qy - 0.4, 22, 9 + rnd() * 4, 44, pick([0x8a8f93, 0x6e7e8c, 0x9a5a3e, 0xb9b2a4]));
    }
    // Vågbrytare med fyr
    const bwLen = R * 0.7;
    const bv = R * 0.85;
    box('plain', q + bwLen / 2, bv, -6, bwLen, qy + 5, 12, 0x8f8a82);
    const lp = toWorld(site, q + bwLen - 4, bv);
    inst.cyl.push([lp.x, qy - 1, lp.z, 7, 12, 7, 0, 0xf4f1ea]);
    inst.cyl.push([lp.x, qy + 11, lp.z, 6.4, 6, 6.4, 0, 0xc23a2c]);
    inst.cyl.push([lp.x, qy + 17, lp.z, 5.8, 8, 5.8, 0, 0xf4f1ea]);
    inst.lamp.push([lp.x, qy + 25, lp.z, 3.6, 3, 3.6, 0, 0xffd27a]);
    inst.spire.push([lp.x, qy + 28, lp.z, 5, 3, 5, 0, 0xc23a2c]);
    colliders.push([lp.x, lp.z, 3.5, 3.5, 0, qy - 1, qy + 31]);
  }

  const result = { inst, colliders };
  layoutCache.set(site.id, result);
  return result;
}
