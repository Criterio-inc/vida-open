// Vindfältet: allt som rör luften runt planet.
//  - grundvind som skiftar i styrka och riktning mellan regioner och långsamt över tid
//  - svagare vind nära marken, starkare på höjd
//  - turbulens som förs med vinden, kraftigare nära mark och i lä
//  - uppvind på lovartsidan av sluttningar, fallvind och virvlar i lä av klippor
//  - termikblåsor över het sand som föds, driver med vinden och dör ut
// Allt är deterministiskt ur världskoordinater och tid.
import * as THREE from 'three';
import { createNoise3D, createNoise2D } from 'simplex-noise';
import { height, distToRiver, WATER_LEVEL, biomeWeights } from './heightfield.js';

const _bw = {};

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(4242);
const n3 = createNoise3D(rnd);
const n2 = createNoise2D(rnd);

function hash3(i, j, k) {
  let h = (i * 374761393 + j * 668265263 + k * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const CELL = 720;        // en termik per cell och livscykel (om förhållandena tillåter)
const LIFE = 260;        // sekunder per livscykel
const RANGE = 7000;      // termiker följs inom detta avstånd

export class WindField {
  constructor() {
    this.t = 0;
    this.thermals = [];
    this.base = new THREE.Vector3();
    this.calm = 1; // global styrka, kan ändras av väder senare
  }

  // Grundvind på marknivå-oberoende höjd (m/s, horisontell)
  baseWind(x, z, out) {
    const ang = 2.2 + 0.7 * n2(x / 26000, z / 26000) + 0.25 * Math.sin(this.t / 300);
    const strength = (3 + 8 * (0.5 + 0.5 * n2(x / 18000 + 40, z / 18000))) * this.calm;
    return out.set(Math.cos(ang) * strength, 0, Math.sin(ang) * strength);
  }

  update(dt, focus) {
    this.t += dt;
    this.baseWind(focus.x, focus.z, this.base);
    // Termiker runt fokus
    const list = [];
    const ci = Math.floor(focus.x / CELL), cj = Math.floor(focus.z / CELL);
    const R = Math.ceil(RANGE / CELL);
    for (let dj = -R; dj <= R; dj++) {
      for (let di = -R; di <= R; di++) {
        const i = ci + di, j = cj + dj;
        const offset = hash3(i, j, 7) * LIFE;
        const k = Math.floor((this.t + offset) / LIFE);
        const roll = hash3(i, j, k);
        if (roll > 0.38) continue;
        const age = (this.t + offset) - k * LIFE;
        const x0 = (i + 0.15 + 0.7 * hash3(i, j, k + 101)) * CELL;
        const z0 = (j + 0.15 + 0.7 * hash3(i, j, k + 202)) * CELL;
        // Torr, solvarm mark ger mest termik; skog och sjöar minst
        const bw = biomeWeights(x0, z0, _bw);
        const warmth = bw.desert + bw.dunes + bw.steppe * 0.85 + bw.forest * 0.3 + bw.mountain * 0.6;
        if (roll > 0.38 * warmth) continue;
        const h = height(x0, z0);
        if (h < WATER_LEVEL + 3 || distToRiver(x0, z0) < 130) continue;
        const drift = this.base;
        const x = x0 + drift.x * age * 0.8, z = z0 + drift.z * age * 0.8;
        const strength = (this.thermalMul ?? 1) * (2.8 + 4.0 * hash3(i, j, k + 303)) * Math.pow(Math.sin(Math.PI * age / LIFE), 0.6);
        const top = 520 + 520 * hash3(i, j, k + 404);
        // Pelaren lutar med vinden; molnet sitter där den slutar
        const leanTop = top / 15;
        list.push({
          capX: x + drift.x * leanTop, capZ: z + drift.z * leanTop,
          id: `${i}:${j}:${k}`, x, z, ground: h,
          r: 130 + 140 * hash3(i, j, k + 505),
          w: strength, top, life: age / LIFE,
          sand: bw.desert + bw.dunes > 0.6 && h < 140, // öken och dyner: dammvirvlar
        });
      }
    }
    this.thermals = list;
  }

  // Luftens hastighet i en punkt. info får extra fält: turb, lift, lee.
  sample(x, y, z, out, info) {
    const hg = height(x, z);
    const ground = Math.max(hg, WATER_LEVEL);
    const agl = Math.max(0, y - ground);
    const base = this.baseWind(x, z, out);
    const speed = base.length();

    // Gränsskikt: svag vind nära mark
    const profile = 0.45 + 0.55 * Math.min(1, Math.log(1 + agl / 3) / Math.log(1 + 120 / 3));

    // Lä: högre terräng uppvind om planet
    const ux = -base.x / (speed || 1), uz = -base.z / (speed || 1);
    let lee = 0;
    for (const d of [35, 80, 150, 240]) {
      const hu = height(x + ux * d, z + uz * d);
      const s = (hu - y + 12) / (30 + d * 0.25);
      if (s > lee) lee = s;
    }
    lee = Math.min(1, Math.max(0, lee));

    out.multiplyScalar(profile * (1 - 0.65 * lee));

    // Lutningsvind: luft som tvingas uppför (lovart) eller faller nedför (lä)
    const e = 6;
    const gx = (height(x + e, z) - height(x - e, z)) / (2 * e);
    const gz = (height(x, z + e) - height(x, z - e)) / (2 * e);
    const decay = Math.exp(-agl / 45);
    let vy = (base.x * gx + base.z * gz) * decay * 0.9;
    vy -= lee * speed * 0.22;
    vy = THREE.MathUtils.clamp(vy, -7, 7);

    // Termik
    let lift = 0;
    for (const th of this.thermals) {
      const above = y - th.ground;
      if (above < 0 || above > th.top) continue;
      // Pelaren lutar med vinden
      const lean = above / 15;
      const dx = x - (th.x + this.base.x * lean), dz = z - (th.z + this.base.z * lean);
      const d2 = dx * dx + dz * dz;
      const reach = th.r * 2.8;
      if (d2 > reach * reach) continue;
      const d = Math.sqrt(d2);
      const vert = Math.min(1, above / 25) * (1 - Math.pow(above / th.top, 3));
      const core = Math.exp(-(d / th.r) * (d / th.r));
      const ring = Math.exp(-Math.pow((d - 1.7 * th.r) / (0.7 * th.r), 2));
      lift += th.w * vert * (core - 0.3 * ring);
    }
    vy += lift;

    // Turbulens som förs med vinden
    const amp = (0.35 + speed * 0.05) * (0.6 + 0.4 * profile)
      + lee * (1.2 + speed * 0.35)
      + (agl < 60 && hg > WATER_LEVEL + 1 ? (1 - agl / 60) * 0.6 : 0)
      + Math.abs(lift) * 0.22;
    const ax = (x - this.base.x * this.t) / 34, az = (z - this.base.z * this.t) / 34, ay = y / 28;
    const tt = this.t * 0.35;
    out.x += n3(ax, ay, az + tt) * amp;
    out.y = vy + n3(ax + 31.7, ay, az - tt) * amp * 0.8;
    out.z += n3(ax - 17.3, ay + 9.1, az) * amp;

    if (info) { info.turb = amp; info.lift = lift; info.lee = lee; info.slope = vy - lift; }
    return out;
  }
}
