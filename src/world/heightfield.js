// Landskapets form: en ren funktion height(x, z) i meter.
// Ökenslätt med dyner, en platåplatta med terrasserade klippor,
// en slingrande flodravin och fristående mesas.
import { createNoise2D } from 'simplex-noise';
import { townInfluence } from './towns.js';
import { HOME, homeInfluence } from './home.js';

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rnd = mulberry32(19620531);
const n2a = createNoise2D(rnd);
const n2b = createNoise2D(rnd);
const n2c = createNoise2D(rnd);

export const WATER_LEVEL = 2.0;

export function fbm(x, z, oct = 4) {
  let a = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) {
    a += amp * n2a(x * f, z * f);
    f *= 2.03; amp *= 0.5;
  }
  return a;
}

const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// Mjuka trappsteg: platta hyllor och branta kanter, som sedimentlager.
function terrace(h, step, sharp = 0.78) {
  const k = Math.floor(h / step);
  const f = h / step - k;
  return (k + smooth(sharp, 1.0, f)) * step;
}

// Flodens mittlinje som x för ett givet z.
export function riverX(z) {
  return 320 * Math.sin(z / 950) + 130 * Math.sin(z / 330 + 1.3) + 38 * Math.sin(z / 97 + 0.4);
}

// Mesas: en per cell med viss chans, deterministiskt.
const CELL = 640;
function hash2(i, j) {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function mesaHeight(x, z) {
  const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
  let best = 0;
  for (let di = -1; di <= 1; di++) {
    for (let dj = -1; dj <= 1; dj++) {
      const i = ci + di, j = cj + dj;
      if (hash2(i, j) > 0.42) continue;
      const px = (i + 0.2 + 0.6 * hash2(i + 11, j)) * CELL;
      const pz = (j + 0.2 + 0.6 * hash2(i, j + 17)) * CELL;
      const r = 55 + 120 * hash2(i + 5, j + 3);
      const h = 35 + 70 * hash2(i + 9, j + 1);
      const dx = x - px, dz = z - pz;
      // Elliptisk och lite oregelbunden kant.
      const ang = Math.atan2(dz, dx);
      const stretch = 1 + 0.45 * hash2(i + 2, j + 8);
      const rr = r * (1 + 0.18 * n2b(Math.cos(ang) * 1.7 + i, Math.sin(ang) * 1.7 + j)) * (Math.abs(Math.cos(ang)) * (stretch - 1) + 1);
      const d = Math.sqrt(dx * dx + dz * dz);
      const m = h * smooth(rr + 30, rr - 6, d); // en hög vägg och platt topp, som omslagets mesas
      if (m > best) best = m;
    }
  }
  return best;
}

// ---------- Biomer ----------
// Två klimatfält delar in världen: fukt (öken → stäpp → skog) och bergighet.
// Kring startpunkten tvingas klimatet till ökenravin.
export const BIOMES = ['desert', 'dunes', 'steppe', 'forest', 'mountain'];

export function biomeWeights(x, z, out = {}) {
  const spawn = Math.exp(-(x * x + z * z) / (6500 * 6500));
  let M = fbm(x / 16000 + 11.3, z / 16000 - 4.1, 3) * 1.7;
  let R = fbm(x / 12000 - 7.7, z / 12000 + 2.9, 3) * 1.7;
  M = M * (1 - spawn) - 0.18 * spawn;
  R = R * (1 - spawn) - 0.5 * spawn;
  const mtn = smooth(0.18, 0.42, R);
  const dune = smooth(-0.3, -0.5, M);
  const forest = smooth(0.24, 0.42, M);
  const wet = smooth(0.0, 0.16, M);
  const steppe = wet * (1 - forest);
  const desert = (1 - dune) * (1 - wet);
  const rest = 1 - mtn;
  out.desert = desert * rest;
  out.dunes = dune * rest;
  out.steppe = steppe * rest;
  out.forest = forest * rest;
  out.mountain = mtn;
  out.M = M; out.R = R;
  return out;
}

function ridged(x, z, oct) {
  let a = 0, amp = 0.5, f = 1, w = 1;
  for (let i = 0; i < oct; i++) {
    let r = 1 - Math.abs(n2b(x * f, z * f));
    r *= r * w;
    w = Math.min(1, r * 1.6);
    a += r * amp;
    f *= 2.1; amp *= 0.5;
  }
  return a;
}

function desertHeight(x, z, d) {
  const base = 30 + fbm(x / 1500, z / 1500) * 14;
  const wind = 0.55;
  const s = x * Math.cos(wind) + z * Math.sin(wind);
  const warp = n2c(x / 520, z / 520) * 2.6;
  const duneMask = smooth(-0.2, 0.5, n2b(x / 2200, z / 2200));
  const dune = Math.pow(1 - Math.abs(Math.sin(s / 95 + warp)), 1.7) * 7 * duneMask;
  const ripple = Math.sin(s / 5.5 + warp * 6) * 0.12;
  let h = base + dune + ripple;

  // Platåbandet kring floden
  const band = 760 + 320 * n2c(z / 2400, 3.1);
  const plat = smooth(band + 180, band - 40, d);
  if (plat > 0) {
    const top = 88 + 22 * fbm(x / 900, z / 900, 3);
    const raw = h + (top - h) * plat;
    h = Math.max(h, terrace(raw, 24, 0.84));
  }
  // Fristående mesas
  const mesaFade = smooth(160, 360, d);
  if (mesaFade > 0) {
    const m = mesaHeight(x, z) * mesaFade;
    if (m > 0.5) h = Math.max(h, base + m);
  }
  return h;
}

// Sanddynhav: höga sicksackdyner i två riktningar
function duneHeight(x, z) {
  const a = 0.55, b = 1.9;
  const s1 = x * Math.cos(a) + z * Math.sin(a);
  const s2 = x * Math.cos(b) + z * Math.sin(b);
  const w1 = n2c(x / 900, z / 900) * 3.2, w2 = n2a(x / 1300 + 5, z / 1300) * 2.5;
  const big = Math.pow(1 - Math.abs(Math.sin(s1 / 190 + w1)), 1.5) * 42;
  const cross = Math.pow(1 - Math.abs(Math.sin(s2 / 260 + w2)), 2.2) * 18;
  const small = Math.pow(1 - Math.abs(Math.sin(s1 / 41 + w1 * 2)), 2) * 3.5;
  return 32 + big + cross + small + fbm(x / 3000, z / 3000, 2) * 20;
}

// Stäpp: mjukt böljande gräsland
function steppeHeight(x, z) {
  return 34 + fbm(x / 2600, z / 2600, 4) * 46 + fbm(x / 520, z / 520, 2) * 7;
}

// Barrskog: kullar och sjöar
export function lakeMask(x, z) {
  return smooth(0.18, 0.42, n2c(x / 1700 + 3.3, z / 1700 - 8.1) + 0.25 * n2a(x / 420, z / 420));
}
function forestHeight(x, z) {
  let h = 46 + fbm(x / 3200, z / 3200, 4) * 90 + fbm(x / 650, z / 650, 3) * 22;
  const lake = lakeMask(x, z);
  if (lake > 0) h = h + (-7 - h) * lake;
  return h;
}

// Berg: åsar och toppar med snö
function mountainHeight(x, z, R) {
  const core = smooth(0.25, 0.7, R);
  // Breda massiv med åsar ovanpå, inte nålar
  const massif = 0.5 + 0.5 * fbm(x / 9000 + 3.7, z / 9000 - 1.2, 3);
  const r = ridged(x / 4300, z / 4300, 5);
  return 80 + massif * (250 + 450 * core) + Math.pow(r, 1.8) * (300 + 650 * core) + fbm(x / 800, z / 800, 3) * 35;
}

// Hav: ett tredje storskaligt fält. Inget hav nära starten.
export function oceanMask(x, z) {
  const spawn = Math.exp(-(x * x + z * z) / (9000 * 9000));
  const C = fbm(x / 26000 - 21.7, z / 26000 + 13.1, 3) * 1.8 + 0.6 * spawn;
  return smooth(-0.22, -0.42, C);
}

const _w = {};
// Landskapet utan städer, flod och fina ojämnheter
export function baseHeight(x, z, w = biomeWeights(x, z, _w)) {
  const d = Math.abs(x - riverX(z));
  let h = 0;
  if (w.desert > 0.001) h += w.desert * desertHeight(x, z, d);
  if (w.dunes > 0.001) h += w.dunes * duneHeight(x, z);
  if (w.steppe > 0.001) h += w.steppe * steppeHeight(x, z);
  if (w.forest > 0.001) h += w.forest * forestHeight(x, z);
  if (w.mountain > 0.001) h += w.mountain * mountainHeight(x, z, w.R);
  const om = oceanMask(x, z);
  if (om > 0) h = h * (1 - om) + (-34 + 10 * n2a(x / 900, z / 900)) * om;
  return h;
}

const _ti = { w: 0, site: null };
// Hur mycket punkten ligger i en ravinvägg (branter och avsatser), 0..1.
// Sätts av height() och läses direkt efteråt av den som behöver den (arbetstrådarna).
export let lastWall = 0;

export function height(x, z) {
  const w = biomeWeights(x, z, _w);
  const rx = riverX(z);
  const d = Math.abs(x - rx);
  let h = baseHeight(x, z, w);

  // Städer: marken jämnas ut mot stadens grundnivå
  const town = townInfluence(x, z, _ti);
  if (town.w > 0) h += (town.site.base - h) * town.w;

  // Floden skär genom alla biomer: terrasserad ravin i öknen,
  // mjuk dalgång i stäpp och skog, brant klyfta genom bergen.
  const w0 = 78 + 30 * n2b(z / 600, 9.7);
  const rw = 22 + 8 * n2a(z / 250, 1.1);
  let canyon;
  if (d < rw) canyon = -1.5 + (WATER_LEVEL + 2.5) * smooth(rw * 0.45, rw, d);
  else if (d < w0) canyon = WATER_LEVEL + 1.0 + (d - rw) * 0.07 + fbm(x / 40, z / 40, 2) * 0.8;
  else {
    const wob = n2c(x / 70, z / 70) * 14;
    const out = Math.max(0, d - w0 + wob);
    const desertRise = terrace(out * (1.5 + 0.6 * n2a(z / 400, 4.2)), 13, 0.55);
    const slope = w.dunes * 0.45 + w.steppe * 0.2 + w.forest * 0.24 + w.mountain * 1.15;
    const softRise = out * slope / Math.max(0.001, 1 - w.desert);
    canyon = WATER_LEVEL + 2.5 + desertRise * w.desert + softRise * (1 - w.desert);
  }
  // Väggzon: ravinen skär ner i marken men punkten ligger ovanför ravinbotten
  lastWall = smooth(2, 8, h - canyon) * smooth(WATER_LEVEL + 3.5, WATER_LEVEL + 7, canyon) * w.desert;
  if (canyon < h) h = canyon;

  // Skrovlighet, mer i berg, nästan ingen i städer
  h += fbm(x / 24, z / 24, 2) * (1.1 + w.mountain * 2.5) * (1 - town.w * 0.9);
  // Hemmabasen: helt plan mark, inskuren i ravinväggen
  const home = homeInfluence(x, z);
  if (home > 0) {
    h += (HOME.y - h) * home;
    lastWall = Math.max(lastWall * (1 - home), smooth(1.5, 5, h - HOME.y)); // berget börjar i en jämn linje vid gräset
  }
  return h;
}

export function distToRiver(x, z) {
  return Math.abs(x - riverX(z));
}

