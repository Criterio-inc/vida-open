// Ringbanor: glödande ringar i terrängen. Varje bana börjar med en större ring
// och en ljuspelare som syns långt bort. Flyg genom startringen så går klockan,
// nästa ring lyser upp och resten väntar dovt.
import * as THREE from 'three';
import { height, riverX, distToRiver, biomeWeights, oceanMask, WATER_LEVEL } from './world/heightfield.js';
import { townInfluence } from './world/towns.js';
import { STYLE } from './style.js';

const CELL = 2400;
const STEP = 165;

function hash3(i, j, k) {
  let h = (i * 374761393 + j * 668265263 + k * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const KIND_NAMES = { river: 'Ravinbanan', slalom: 'Mesaslalom', town: 'Gatubanan', valley: 'Dalbanan', coast: 'Kustbanan' };
const _w = {}, _t = { w: 0, site: null };

const cache = new Map();
function courseAt(i, j) {
  const key = i * 100003 + j;
  if (cache.has(key)) return cache.get(key);
  const c = makeCourse(i, j);
  cache.set(key, c);
  return c;
}

// Höjd över marken och vattnet vid en punkt
const groundAt = (x, z) => Math.max(height(x, z), WATER_LEVEL);

function makeCourse(i, j) {
  if (hash3(i, j, 1) > 0.7) return null;
  let x = (i + 0.2 + 0.6 * hash3(i, j, 2)) * CELL;
  let z = (j + 0.2 + 0.6 * hash3(i, j, 3)) * CELL;
  if (Math.hypot(x, z + 600) < 700) return null;
  const w = biomeWeights(x, z, _w);
  const town = townInfluence(x, z, _t);
  const rings = [];
  let kind;

  if (town.site && town.site.kind !== 'village' && hash3(i, j, 4) < 0.8) {
    // Längs gatan v = 0 genom orten, över de låga husen
    const s = town.site;
    kind = 'town';
    const c = Math.cos(s.angle), sn = Math.sin(s.angle);
    const L = s.R * 0.85, y = s.base + (s.kind === 'city' ? 42 : 26);
    for (let u = -L; u <= L; u += 120) rings.push({ x: s.x + u * c, z: s.z + u * sn, y: y + 6 * Math.sin(u / 90), dir: [c, sn], r: 12 });
  } else if (distToRiver(x, z) < 900 && w.desert > 0.5 && !town.site) {
    // Nere i ravinen, längs floden
    kind = 'river';
    const z0 = z;
    for (let k = 0; k < 10; k++) {
      const zz = z0 - k * STEP * 0.95;
      const xx = riverX(zz);
      const dx = riverX(zz - 5) - riverX(zz + 5);
      const l = Math.hypot(dx, -10);
      rings.push({ x: xx, z: zz, y: WATER_LEVEL + 16 + 6 * Math.sin(k * 1.3), dir: [dx / l, -10 / l], r: 13 });
    }
  } else {
    // Slalom (öken), dalbana (berg) eller kustbana: en slingrande väg som följer marken
    kind = w.mountain > 0.5 ? 'valley' : oceanMask(x, z) > 0.2 ? 'coast' : 'slalom';
    if (town.w > 0.2) return null;
    let ang = hash3(i, j, 5) * Math.PI * 2;
    let px = x, pz = z;
    const lift = kind === 'valley' ? 45 : 26;
    for (let k = 0; k < 10; k++) {
      // Svängen väljs mot lägre mark, så banan söker sig genom dalar och mellan mesor
      let best = ang, bestH = Infinity;
      for (const da of [-0.7, -0.35, 0, 0.35, 0.7]) {
        const a = ang + da * (k ? 1 : 0) + Math.sin(k * 1.7 + i) * 0.15;
        const h = groundAt(px + Math.cos(a) * STEP, pz + Math.sin(a) * STEP) + Math.abs(da) * 6;
        if (h < bestH) { bestH = h; best = a; }
      }
      ang = best;
      const nx = px + Math.cos(ang) * STEP, nz = pz + Math.sin(ang) * STEP;
      // Höjden: över marken längs hela sträckan dit
      let top = 0;
      for (let t = 0; t <= 1; t += 0.25) top = Math.max(top, groundAt(px + (nx - px) * t, pz + (nz - pz) * t));
      rings.push({ x: px, z: pz, y: top + lift + 8 * Math.sin(k * 1.1 + j), dir: [Math.cos(ang), Math.sin(ang)], r: 12 });
      px = nx; pz = nz;
    }
  }
  if (rings.length < 5) return null;
  // Ingen ring får sitta inne i marken
  for (const r of rings) r.y = Math.max(r.y, groundAt(r.x, r.z) + r.r + 5);
  rings[0].r *= 1.5;
  return { id: `r${i}:${j}`, kind, name: KIND_NAMES[kind], rings, x: rings[0].x, z: rings[0].z };
}

export function coursesNear(x, z, radius) {
  const out = [];
  const n = Math.ceil(radius / CELL) + 1;
  const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
  for (let dj = -n; dj <= n; dj++) for (let di = -n; di <= n; di++) {
    const c = courseAt(ci + di, cj + dj);
    if (c && Math.hypot(c.x - x, c.z - z) < radius) out.push(c);
  }
  return out;
}

// ---------- I världen ----------
const torus = new THREE.TorusGeometry(1, 0.055, STYLE.light ? 5 : 8, STYLE.light ? 28 : 48);
export const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true).translate(0, 0.5, 0);

// Alla ringar i världen ritas på en gång. ringC är varje rings färg och täckning.
const MAX = 512;
export function ringPool(max = MAX) {
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: STYLE.light, side: THREE.DoubleSide, forceSinglePass: true });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 ringC;\nvarying vec4 vRing;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRing = ringC;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vRing;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor *= vRing;');
  };
  const mesh = new THREE.InstancedMesh(torus.clone(), mat, max);
  mesh.geometry.setAttribute('ringC', new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4));
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

export class Rings {
  constructor(world, ui, save) {
    this.world = world;
    this.ui = ui; // { place, toast, chime, score(points, label) }
    this.save = save;
    this.save.courses ||= {};
    this.loaded = new Map();
    this.pool = ringPool();
    world.add(this.pool);
    this.active = null;
    this.scanT = 0;
    this.t = 0;
    this.colors = {
      idle: new THREE.Color(1.6, 1.25, 0.8),
      next: new THREE.Color(3.2, 2.2, 0.9),
      done: new THREE.Color(0.9, 1.6, 1.3),
    };
  }

  scan(focus) {
    const near = coursesNear(focus.x, focus.z, STYLE.light ? 4500 : 7000);
    const ids = new Set(near.map((c) => c.id));
    let changed = false;
    for (const c of near) {
      if (this.loaded.has(c.id)) continue;
      const g = new THREE.Group();
      // Ljuspelare vid startringen, syns på långt håll
      const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.0, 0.6), transparent: true, opacity: 0.12, depthWrite: false, toneMapped: STYLE.light, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, fog: false }));
      const r0 = c.rings[0];
      beam.position.set(r0.x, groundAt(r0.x, r0.z), r0.z);
      beam.scale.set(3.2, 420, 3.2);
      g.add(beam);
      this.world.add(g);
      this.loaded.set(c.id, { c, g, looks: c.rings.map(() => ({ color: this.colors.idle, a: 0 })), beam, side: c.rings.map(() => 0) });
      changed = true;
    }
    for (const [id, it] of this.loaded) {
      if (ids.has(id) || this.active?.id === id) continue;
      this.world.remove(it.g);
      it.beam.material.dispose();
      this.loaded.delete(id);
      changed = true;
    }
    if (changed) this.arrange(focus);
  }

  // Ringarnas lägen, räknade från en punkt nära planet så att de inte skakar långt från världens mitt
  arrange(focus) {
    const at = this.pool.position.set(Math.round(focus.x), 0, Math.round(focus.z)), o = new THREE.Object3D();
    let n = 0;
    for (const it of this.loaded.values()) for (const r of it.c.rings) {
      if (n === MAX) break;
      o.position.set(r.x - at.x, r.y, r.z - at.z);
      o.scale.setScalar(r.r);
      o.rotation.y = Math.atan2(r.dir[0], r.dir[1]); // öppningen vänd längs banan
      o.updateMatrix();
      this.pool.setMatrixAt(n++, o.matrix);
    }
    this.pool.count = n;
    this.pool.instanceMatrix.needsUpdate = true;
  }

  // Ringarnas färger just nu
  paint() {
    const c = this.pool.geometry.attributes.ringC;
    let n = 0;
    for (const it of this.loaded.values()) for (const l of it.looks) if (n < MAX) c.setXYZW(n++, l.color.r, l.color.g, l.color.b, l.a);
    c.needsUpdate = true;
  }

  // Har planet passerat ringens plan inom radien sedan förra bilden?
  crossed(it, k, p) {
    const r = it.c.rings[k];
    const v = (p.x - r.x) * r.dir[0] + (p.z - r.z) * r.dir[1];
    const prev = it.side[k];
    it.side[k] = v;
    // Bara framåt längs banan: från baksidan till framsidan
    if (!(prev < 0 && v >= 0)) return false;
    const lx = (p.x - r.x) * -r.dir[1] + (p.z - r.z) * r.dir[0];
    return Math.hypot(lx, p.y - r.y) < r.r * 1.05;
  }

  // hold: en av de fem flygningarna pågår, då göms de fria ringbanorna
  update(dt, flight, hold = false) {
    if (hold !== this.held) { this.held = hold; this.pool.visible = !hold; if (hold) this.active = null; for (const it of this.loaded.values()) { it.g.visible = !hold; it.side.fill(0); } }
    if (hold) return;
    this.t += dt;
    const p = flight.pos;
    this.scanT -= dt;
    if (this.scanT <= 0) { this.scanT = 1.2; this.scan(p); }

    const pulse = 0.75 + 0.25 * Math.sin(this.t * 5);
    for (const [id, it] of this.loaded) {
      const active = this.active?.id === id;
      it.beam.visible = !active;
      it.beam.material.opacity = (0.1 + 0.04 * Math.sin(this.t * 1.5)) * (STYLE.light ? 0.45 : 1); // skärmens egen blandning lyser starkare
      if (!active) {
        if (this.crossed(it, 0, p) && !flight.onGround) this.start(it);
        it.looks.forEach((l, k) => { l.color = this.colors.idle; l.a = k === 0 ? 0.75 * pulse : 0.3; });
        continue;
      }
      const a = this.active;
      it.looks.forEach((l, k) => {
        if (k < a.next) { l.color = this.colors.done; l.a = this.t - (a.passedAt[k] || 0) < 1.2 ? 0.5 : 0; }
        else if (k === a.next) { l.color = this.colors.next; l.a = 0.95 * pulse; }
        else { l.color = this.colors.idle; l.a = 0.35; }
      });
      if (this.crossed(it, a.next, p)) this.passRing(it);
      // Avbryt om man tappat banan
      const nr = it.c.rings[Math.min(a.next, it.c.rings.length - 1)];
      if (this.t - a.lastT > 28 || Math.hypot(p.x - nr.x, p.z - nr.z) > 1400 || flight.crashed) this.abort('Banan avbruten');
    }
    this.paint();
  }

  start(it) {
    this.active = { id: it.c.id, next: 1, t0: this.t, lastT: this.t, passedAt: [this.t] };
    it.side = it.c.rings.map(() => 0);
    const best = this.save.courses[it.c.id];
    this.ui.chime('pass');
    this.ui.place(it.c.name, `${it.c.rings.length} ringar${best ? ` · rekord ${best.toFixed(1)} s` : ''}`);
  }

  passRing(it) {
    const a = this.active;
    a.passedAt[a.next] = this.t;
    a.lastT = this.t;
    a.next++;
    this.ui.score(50, 'Ring');
    if (a.next >= it.c.rings.length) {
      const time = this.t - a.t0;
      const best = this.save.courses[it.c.id];
      const record = !best || time < best;
      if (record) this.save.courses[it.c.id] = time;
      this.ui.chime('found');
      this.ui.score(record ? 600 : 400, record ? 'Banrekord' : 'Bana klar');
      this.ui.place(it.c.name, `${time.toFixed(1)} s${record ? (best ? ' · nytt rekord' : ' · första gången') : ` · rekord ${best.toFixed(1)} s`}`);
      this.ui.persist();
      this.active = null;
    } else {
      this.ui.chime('ring', a.next);
    }
  }

  abort(text) {
    this.active = null;
    this.ui.toast(text, 1800);
  }
}
