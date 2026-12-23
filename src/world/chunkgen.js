// Ren datagenerering för terräng och vegetation. Körs i Web Workers.
// Allt returneras som typade arrayer i lokala koordinater (relativt rutans hörn)
// så att precisionen håller hur långt bort i världen man än flyger.
import * as THREE from 'three';
import { height, distToRiver, WATER_LEVEL, fbm, biomeWeights, lakeMask } from './heightfield.js';
import * as HF from './heightfield.js';
import { townInfluence, streetAt } from './towns.js';
import { homeInfluence, homeClear } from './home.js';

const _ti = { w: 0, site: null };

const SKIRT = 18;

const C = {
  sand: new THREE.Color('#e4b483'),
  sandLight: new THREE.Color('#edc699'),
  sandDark: new THREE.Color('#d6a372'),
  plateau: new THREE.Color('#e3aa7a'),
  rock1: new THREE.Color('#d98a63'),
  rock2: new THREE.Color('#e39a72'),
  rock3: new THREE.Color('#c97a56'),
  rock4: new THREE.Color('#edb38c'),
  bank: new THREE.Color('#9aa257'),
  bankDark: new THREE.Color('#6f8a45'),
  bed: new THREE.Color('#8f8a5c'),
  duneSand: new THREE.Color('#eab174'),
  duneShade: new THREE.Color('#d9955a'),
  grass: new THREE.Color('#b3a660'),
  grassGreen: new THREE.Color('#8f9a52'),
  grassDry: new THREE.Color('#cdb57a'),
  soil: new THREE.Color('#9b7a55'),
  forestFloor: new THREE.Color('#3f5a30'),
  forestMeadow: new THREE.Color('#6b8445'),
  shore: new THREE.Color('#b9a57c'),
  stone: new THREE.Color('#8a857c'),
  stoneDark: new THREE.Color('#5f5b56'),
  alpine: new THREE.Color('#6f8550'),
  snow: new THREE.Color('#f4f6f8'),
  asphalt: new THREE.Color('#5a5753'),
  paving: new THREE.Color('#aaa294'),
  seaShallow: new THREE.Color('#c9b88e'),
  seaMid: new THREE.Color('#3f8f8a'),
  seaDeep: new THREE.Color('#163a52'),
};
const LOT = { nordic: new THREE.Color('#5d7a3c'), farm: new THREE.Color('#a59a62'), alpine: new THREE.Color('#6f8550'), adobe: new THREE.Color('#d4ad80') };
const acc = new THREE.Color();
const bw = {};
const tmp = new THREE.Color();
const tmp2 = new THREE.Color();

function rockColor(y, x, z, out) {
  const band = Math.sin(y * 0.55 + fbm(x / 300, z / 300, 2) * 2.5) * 0.5 + 0.5;
  const band2 = Math.sin(y * 1.9 + 1.7) * 0.5 + 0.5;
  out.copy(C.rock1).lerp(C.rock2, band);
  if (band2 > 0.72) out.lerp(C.rock4, 0.75);
  if (band < 0.3) out.lerp(C.rock3, 0.8);
  return out;
}

function desertColor(x, y, z, ny, out) {
  const slope = 1 - ny;
  const dr = distToRiver(x, z);
  const grain = fbm(x / 60, z / 60, 2);
  out.copy(C.sand).lerp(grain > 0 ? C.sandLight : C.sandDark, Math.abs(grain) * 0.9);
  if (y > 70) out.lerp(C.plateau, Math.min(1, (y - 70) / 40) * 0.6);
  if (dr < 75 && y < WATER_LEVEL + 9) {
    const g = (1 - dr / 75) * (0.55 + 0.45 * fbm(x / 18, z / 18, 2));
    out.lerp(tmp2.copy(C.bank).lerp(C.bankDark, grain * 0.5 + 0.5), Math.min(0.85, Math.max(0, g)));
  }
  if (y < WATER_LEVEL + 0.4) out.lerp(C.bed, 0.7);
  // Klippfärgen läggs i skuggningen per pixel; här bara en svag ton så att avlägsen terräng stämmer
  out.lerp(rockColor(y, x, z, tmp), THREE.MathUtils.smoothstep(slope, 0.2, 0.6) * 0.5);
  return out;
}

function duneColor(x, y, z, ny, out) {
  const grain = fbm(x / 80, z / 80, 2);
  out.copy(C.duneSand).lerp(C.duneShade, Math.max(0, Math.min(1, (1 - ny) * 3 + grain * 0.3)));
  return out;
}

function steppeColor(x, y, z, ny, out) {
  const g = fbm(x / 140, z / 140, 3);
  out.copy(C.grass).lerp(g > 0 ? C.grassGreen : C.grassDry, Math.min(1, Math.abs(g) * 1.6));
  const slope = 1 - ny;
  if (slope > 0.18) out.lerp(C.soil, THREE.MathUtils.smoothstep(slope, 0.18, 0.4));
  if (y < WATER_LEVEL + 1.5) out.lerp(C.shore, 0.7);
  return out;
}

function forestColor(x, y, z, ny, out) {
  const g = fbm(x / 110, z / 110, 3);
  out.copy(C.forestFloor).lerp(C.forestMeadow, THREE.MathUtils.smoothstep(g, 0.05, 0.35));
  const slope = 1 - ny;
  if (slope > 0.3) out.lerp(C.stone, THREE.MathUtils.smoothstep(slope, 0.3, 0.55));
  const shore = Math.max(lakeMask(x, z) > 0.02 ? 1 : 0, 0) * (1 - THREE.MathUtils.smoothstep(y, WATER_LEVEL + 0.5, WATER_LEVEL + 3));
  if (shore > 0 || y < WATER_LEVEL + 2) out.lerp(C.shore, Math.max(shore, y < WATER_LEVEL + 2 ? 0.75 : 0));
  return out;
}

function mountainColor(x, y, z, ny, out) {
  const slope = 1 - ny;
  const n = fbm(x / 90, z / 90, 3);
  // Grått berg med mörkare band
  out.copy(C.stone).lerp(C.stoneDark, Math.min(1, Math.max(0, 0.5 + n + Math.sin(y * 0.08) * 0.25)));
  // Alpin äng lågt och på flackt
  const meadow = (1 - THREE.MathUtils.smoothstep(y, 380, 640)) * (1 - THREE.MathUtils.smoothstep(slope, 0.25, 0.45));
  if (meadow > 0) out.lerp(C.alpine, meadow * 0.9);
  // Snö högt och där det inte är för brant
  const snowLine = 640 + 90 * fbm(x / 1200, z / 1200, 2);
  const snow = THREE.MathUtils.smoothstep(y, snowLine - 40, snowLine + 60) * (1 - THREE.MathUtils.smoothstep(slope, 0.55, 0.78));
  if (snow > 0) out.lerp(C.snow, snow);
  if (y < WATER_LEVEL + 2) out.lerp(C.shore, 0.6);
  return out;
}

const COLOR_FNS = { desert: desertColor, dunes: duneColor, steppe: steppeColor, forest: forestColor, mountain: mountainColor };

function colorAt(x, y, z, ny, out) {
  biomeWeights(x, z, bw);
  out.setRGB(0, 0, 0);
  for (const b in COLOR_FNS) {
    const w = bw[b];
    if (w < 0.002) continue;
    COLOR_FNS[b](x, y, z, ny, acc);
    out.r += acc.r * w; out.g += acc.g * w; out.b += acc.b * w;
  }
  // Städer: gator och gårdar
  const t = townInfluence(x, z, _ti);
  if (t.w > 0.05 && Math.abs(y - t.site.base) < 4) {
    const site = t.site;
    let c;
    if (t.w > 0.92 && Math.hypot(x - site.x, z - site.z) < site.R * 0.93 && streetAt(site, x, z)) c = C.asphalt;
    else c = site.kind === 'city' && Math.hypot(x - site.x, z - site.z) < site.R * 0.6 ? C.paving : LOT[site.style];
    if (site.coastal) {
      const u = (x - site.x) * Math.cos(site.angle) + (z - site.z) * Math.sin(site.angle);
      if (u > site.R * 0.62) c = C.paving;
    }
    out.lerp(c, THREE.MathUtils.smoothstep(t.w, 0.5, 0.9) * (1 - THREE.MathUtils.smoothstep(1 - ny, 0.2, 0.45)));
  }
  // Hemmabasen: klippt gräs som tonar ut i sanden
  const home = homeInfluence(x, z);
  if (home > 0.3) {
    const g = fbm(x / 26, z / 26, 2);
    tmp.copy(C.bank).lerp(C.grassDry, 0.35).lerp(g > 0 ? C.bankDark : C.grassDry, Math.min(0.55, Math.abs(g) * 1.3));
    out.lerp(tmp, THREE.MathUtils.smoothstep(home + g * 0.25, 0.55, 0.95) * 0.85 * (1 - THREE.MathUtils.smoothstep(1 - ny, 0.05, 0.2)));
  }
  // Under vattnet: sand som blir turkos och sedan djupblå
  if (y < WATER_LEVEL + 0.3) {
    const depth = WATER_LEVEL - y;
    tmp.copy(C.seaShallow).lerp(C.seaMid, THREE.MathUtils.smoothstep(depth, 0.5, 6));
    tmp.lerp(C.seaDeep, THREE.MathUtils.smoothstep(depth, 6, 30));
    out.lerp(tmp, THREE.MathUtils.smoothstep(depth, -0.3, 1.5));
  }
  return out;
}

// En terrängruta med hörn i (x0, z0), sidan size och seg rutsteg.
export function buildChunkData(x0, z0, size, seg) {
  const step = size / seg;
  const n = seg + 1;
  // Höjder med en extra ring om tre punkter: för normaler och för skuggning i svackor
  const O = 3, g = seg + 1 + 2 * O;
  const H = new Float32Array(g * g);
  const WZ = new Float32Array(g * g);
  const at = (i, j) => H[(j + O) * g + i + O];
  const wallAt = (i, j) => WZ[(j + O) * g + i + O];
  let minY = Infinity, maxY = -Infinity;
  for (let j = 0; j < g; j++) {
    for (let i = 0; i < g; i++) {
      const h = height(x0 + (i - O) * step, z0 + (j - O) * step);
      H[j * g + i] = h;
      WZ[j * g + i] = HF.lastWall;
      if (h < minY) minY = h;
      if (h > maxY) maxY = h;
    }
  }
  const vCount = n * n + n * 4;
  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 3);
  // Per punkt: andel röd sandsten, grått berg och sand. Skuggningen ritar skikt och sandribbor ur dem.
  const rk = new Float32Array(vCount * 3);
  const ao = new Float32Array(vCount);
  const wall = new Float32Array(vCount);
  const idx = new Uint32Array(seg * seg * 6 + 4 * seg * 12);
  let p = 0, q = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const hx = at(i + 1, j) - at(i - 1, j);
      const hz = at(i, j + 1) - at(i, j - 1);
      const inv = 1 / Math.hypot(hx, 2 * step, hz);
      const nx = -hx * inv, ny = 2 * step * inv, nz = -hz * inv;
      const lx = i * step, lz = j * step, y = at(i, j);
      pos[p * 3] = lx; pos[p * 3 + 1] = y; pos[p * 3 + 2] = lz;
      nor[p * 3] = nx; nor[p * 3 + 1] = ny; nor[p * 3 + 2] = nz;
      colorAt(x0 + lx, y, z0 + lz, ny, tmp);
      col[p * 3] = tmp.r; col[p * 3 + 1] = tmp.g; col[p * 3 + 2] = tmp.b;
      // Andel röd sandsten, grått berg och sand som marken HAR, oberoende av lutning.
      // Skuggningen avgör per pixel efter ytans lutning var det blir klippa och var det blir sand.
      const town = _ti.w > 0.5 ? 0 : 1; // colorAt har just räknat orten för punkten
      const dry = y > WATER_LEVEL + 1 ? 1 : 0;
      rk[p * 3] = Math.min(1, bw.desert + bw.dunes * 0.5 + bw.steppe * 0.3) * town * dry;
      rk[p * 3 + 1] = Math.min(1, bw.mountain + bw.forest * 0.6) * town * dry;
      rk[p * 3 + 2] = Math.min(1, bw.desert + bw.dunes) * (y > WATER_LEVEL + 0.5 ? 1 : 0) * town * (homeInfluence(x0 + lx, z0 + lz) > 0.7 ? 0 : 1);
      // Svackor och klippfötter blir mörkare, kanter och krön lite ljusare
      const around = (at(i - O, j) + at(i + O, j) + at(i, j - O) + at(i, j + O)) / 4;
      const dip = around - y;
      ao[p] = Math.min(1.05, Math.max(0.78, 1 - dip * 0.018 / Math.max(1, step / 4)));
      wall[p] = wallAt(i, j);
      p++;
    }
  }
  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b;
      idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
  }
  // Kjolar längs kanterna döljer sprickor mot grannar med annan upplösning
  const edges = [(k) => k, (k) => seg * n + k, (k) => k * n, (k) => k * n + seg];
  for (let e = 0; e < 4; e++) {
    const start = p;
    for (let k = 0; k <= seg; k++) {
      const src = edges[e](k);
      pos[p * 3] = pos[src * 3]; pos[p * 3 + 1] = pos[src * 3 + 1] - SKIRT; pos[p * 3 + 2] = pos[src * 3 + 2];
      nor[p * 3] = nor[src * 3]; nor[p * 3 + 1] = nor[src * 3 + 1]; nor[p * 3 + 2] = nor[src * 3 + 2];
      col[p * 3] = col[src * 3]; col[p * 3 + 1] = col[src * 3 + 1]; col[p * 3 + 2] = col[src * 3 + 2];
      rk[p * 3] = rk[src * 3]; rk[p * 3 + 1] = rk[src * 3 + 1]; rk[p * 3 + 2] = rk[src * 3 + 2]; ao[p] = ao[src]; wall[p] = wall[src];
      p++;
    }
    for (let k = 0; k < seg; k++) {
      const a = edges[e](k), b = edges[e](k + 1), sa = start + k, sb = start + k + 1;
      idx[q++] = a; idx[q++] = b; idx[q++] = sa; idx[q++] = b; idx[q++] = sb; idx[q++] = sa;
      idx[q++] = a; idx[q++] = sa; idx[q++] = b; idx[q++] = b; idx[q++] = sa; idx[q++] = sb;
    }
  }
  return { pos, nor, col, rk, ao, wall, idx, minY: minY - SKIRT, maxY };
}

function slopeAt(x, z) {
  const e = 2;
  const hx = height(x + e, z) - height(x - e, z);
  const hz = height(x, z + e) - height(x, z - e);
  return Math.sqrt(hx * hx + hz * hz) / (2 * e);
}

// Vegetation för en cell med hörn i (x0, z0). Matriser i lokala koordinater.
// density < 1 glesar ut (används längre från planet).
export const VEG_TYPES = ['bush', 'tree', 'cactus', 'rock', 'pine', 'grass'];

export function buildVegData(x0, z0, size, seed, density = 1) {
  let s = (seed % 2147483646) + 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out = {};
  for (const t of VEG_TYPES) out[t] = [];
  const N = Math.round(size * size * 0.02 * density);
  const w = {};
  for (let k = 0; k < N; k++) {
    const lx = rnd() * size, lz = rnd() * size;
    const x = x0 + lx, z = z0 + lz;
    const h = height(x, z);
    if (h < WATER_LEVEL + 0.6) continue;
    if (townInfluence(x, z, _ti).w > 0.8 || homeClear(x, z)) continue;
    const it = (type, scale, extra = 0) => out[type].push([lx, h, lz, scale, extra]);
    biomeWeights(x, z, w);
    // Välj biom för just den här punkten efter vikterna (ger mjuka blandzoner)
    let pick = rnd(), biome = 'desert';
    for (const b of ['desert', 'dunes', 'steppe', 'forest', 'mountain']) { pick -= w[b]; if (pick <= 0) { biome = b; break; } }
    const sl = slopeAt(x, z);
    if (sl > 0.4 && homeInfluence(x, z) > 0.01) continue; // inga lösa stenar i klippan ovanför basen
    const r = rnd();
    const dr = distToRiver(x, z);

    if (biome === 'desert') {
      if (sl > 0.55) { if (r < 0.012) it('rock', 1.5 + rnd() * 3.5); continue; }
      if (dr < 70 && h < WATER_LEVEL + 10) {
        if (r < 0.32) it('bush', 0.8 + rnd() * 1.8, 1);
        else if (r < 0.42) it('tree', 0.8 + rnd() * 0.7, 0);
        else if (r < 0.46) it('rock', 0.6 + rnd() * 1.8);
        continue;
      }
      if (sl > 0.25) { if (r < 0.06) it('rock', 0.5 + rnd() * 1.6); continue; } // rasbrant vid klippfoten
      if (r < 0.05) it('bush', 0.4 + rnd() * 0.9, 0);
      else if (r < 0.085) it('grass', 0.5 + rnd() * 0.5, 3);
      else if (r < 0.056) it('cactus', 0.7 + rnd() * 0.7);
      else if (r < 0.06) it('rock', 0.4 + rnd() * 1.2);
    } else if (biome === 'dunes') {
      if (r < 0.004 && sl < 0.2) it('bush', 0.4 + rnd() * 0.6, 0);
    } else if (biome === 'steppe') {
      if (sl > 0.45) { if (r < 0.02) it('rock', 1 + rnd() * 2); continue; }
      const nearWater = dr < 90 || h < WATER_LEVEL + 4;
      if (r < 0.3) it('grass', 0.6 + rnd() * 0.8, 0);
      else if (r < 0.34) it('bush', 0.5 + rnd() * 1.0, 1);
      else if (r < (nearWater ? 0.44 : 0.348)) it('tree', 0.9 + rnd() * 0.8, 2);
    } else if (biome === 'forest') {
      if (sl > 0.6) { if (r < 0.02) it('rock', 1.5 + rnd() * 2.5); continue; }
      // Gläntor och täta bestånd via brus
      const dens = THREE.MathUtils.smoothstep(fbm(x / 380 + 9, z / 380, 2), -0.25, 0.2);
      if (r < 0.4 * dens) it('pine', 0.75 + rnd() * 0.7);
      else if (r < 0.4 * dens + 0.03) it('tree', 0.9 + rnd() * 0.6, 3);
      else if (r < 0.4 * dens + 0.08) it('grass', 0.5 + rnd() * 0.6, 1);
      else if (r < 0.4 * dens + 0.09) it('rock', 0.6 + rnd() * 1.4);
    } else {
      // Berg: glesa granar under trädgränsen, sten, alpgräs
      if (sl > 0.7) { if (r < 0.01) it('rock', 2 + rnd() * 3); continue; }
      const treeline = 600 + 60 * fbm(x / 900, z / 900, 2);
      if (h < treeline && r < 0.16 * (1 - h / treeline) + 0.02) it('pine', 0.6 + rnd() * 0.6);
      else if (h < treeline + 150 && r < 0.2) it('grass', 0.4 + rnd() * 0.5, 2);
      else if (r < 0.23) it('rock', 0.8 + rnd() * 2.2);
    }
  }

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const sv = new THREE.Vector3(), pv = new THREE.Vector3(), c = new THREE.Color();
  const result = {};
  for (const type of VEG_TYPES) {
    const list = out[type];
    const mats = new Float32Array(list.length * 16);
    const cols = new Float32Array(list.length * 3);
    list.forEach(([x, h, z, sc, kind], i) => {
      e.set(0, rnd() * 6.28, 0);
      if (type === 'bush') {
        q.setFromEuler(e);
        m.compose(pv.set(x, h + sc * 0.25, z), q, sv.set(sc * (0.8 + rnd() * 0.5), sc, sc * (0.8 + rnd() * 0.5)));
        if (kind) c.setHSL(0.19 + rnd() * 0.05, 0.3 + rnd() * 0.1, 0.32 + rnd() * 0.07);
        else c.setHSL(0.15 + rnd() * 0.05, 0.25 + rnd() * 0.1, 0.36 + rnd() * 0.07);
      } else if (type === 'tree') {
        q.setFromEuler(e);
        // kind 2 = akacia (platt krona), 3 = lövträd i skog
        const flat = kind === 2 ? 0.55 : 1;
        m.compose(pv.set(x, h - 0.2, z), q, sv.set(sc * (kind === 2 ? 1.5 : 1), sc * flat * (0.85 + rnd() * 0.4), sc * (kind === 2 ? 1.5 : 1)));
        if (kind === 2) c.setHSL(0.2 + rnd() * 0.05, 0.4, 0.26 + rnd() * 0.06);
        else if (kind === 3) c.setHSL(0.22 + rnd() * 0.06, 0.5, 0.28 + rnd() * 0.08);
        else c.setHSL(0.18 + rnd() * 0.05, 0.32 + rnd() * 0.1, 0.32 + rnd() * 0.07);
      } else if (type === 'cactus') {
        q.setFromEuler(e);
        m.compose(pv.set(x, h - 0.2, z), q, sv.set(sc, sc * (0.8 + rnd() * 0.5), sc));
        c.setHSL(0.27 + rnd() * 0.04, 0.38, 0.33 + rnd() * 0.08);
      } else if (type === 'pine') {
        e.x = (rnd() - 0.5) * 0.08; e.z = (rnd() - 0.5) * 0.08; q.setFromEuler(e);
        const tall = 0.85 + rnd() * 0.5;
        m.compose(pv.set(x, h - 0.3, z), q, sv.set(sc, sc * tall, sc));
        c.setHSL(0.36 + rnd() * 0.06, 0.35 + rnd() * 0.15, 0.17 + rnd() * 0.07);
      } else if (type === 'grass') {
        q.setFromEuler(e);
        m.compose(pv.set(x, h - 0.05, z), q, sv.set(sc, sc * (0.7 + rnd() * 0.6), sc));
        if (kind === 3) c.setHSL(0.11 + rnd() * 0.04, 0.42, 0.52 + rnd() * 0.1);
        else if (kind === 1) c.setHSL(0.22 + rnd() * 0.05, 0.4, 0.3 + rnd() * 0.08);
        else if (kind === 2) c.setHSL(0.2 + rnd() * 0.05, 0.3, 0.38 + rnd() * 0.08);
        else c.setHSL(0.12 + rnd() * 0.05, 0.45, 0.45 + rnd() * 0.1);
      } else {
        e.set((rnd() - 0.5) * 0.5, rnd() * 6.28, (rnd() - 0.5) * 0.5); q.setFromEuler(e);
        m.compose(pv.set(x, h - sc * 0.22, z), q, sv.set(sc * (1 + rnd()), sc * (0.6 + rnd() * 0.5), sc * (1 + rnd())));
        const grey = biomeWeights(x0 + x, z0 + z, w).mountain + w.forest + w.steppe * 0.5;
        if (grey > 0.5) c.setHSL(0.11, 0.03 + rnd() * 0.03, 0.32 + rnd() * 0.12);
        else c.setHSL(0.03 + rnd() * 0.03, 0.5 + rnd() * 0.2, 0.36 + rnd() * 0.14);
      }
      m.toArray(mats, i * 16);
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    });
    result[type] = { mats, cols, count: list.length };
  }
  return result;
}

// Stadens instanser som typade arrayer: [x, y0, z, sx, sy, sz, rotY, färg]
import { layoutTown, siteAt } from './towns.js';
export const TOWN_CATS = ['wall', 'roof', 'plain', 'hull', 'dome', 'spire', 'cyl', 'lamp'];
export function buildTownData(i, j) {
  const site = siteAt(i, j);
  if (!site) return null;
  const { inst, colliders } = layoutTown(site);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const pv = new THREE.Vector3(), sv = new THREE.Vector3(), c = new THREE.Color();
  const out = {};
  for (const cat of TOWN_CATS) {
    const list = inst[cat];
    const mats = new Float32Array(list.length * 16), cols = new Float32Array(list.length * 3);
    list.forEach(([x, y, z, sx, sy, sz, rot, color], k) => {
      e.set(0, rot, 0); q.setFromEuler(e);
      m.compose(pv.set(x - site.x, y, z - site.z), q, sv.set(sx, sy, sz));
      m.toArray(mats, k * 16);
      c.setHex(color);
      cols[k * 3] = c.r; cols[k * 3 + 1] = c.g; cols[k * 3 + 2] = c.b;
    });
    out[cat] = { mats, cols, count: list.length };
  }
  const col = new Float32Array(colliders.length * 7);
  colliders.forEach((cl, k) => col.set(cl, k * 7));
  return { cats: out, colliders: col, cx: site.x, cz: site.z, R: site.R };
}
