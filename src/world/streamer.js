// Strömmande värld: rutor och vegetation byggs i bakgrundstrådar
// runt planet och byts ut i takt med att det flyger vidare.
//
// Nivåer (storceller om 1024 m):
//   fin    – 512 m-rutor: 4 m upplösning närmast planet, 8 m i nästa ring
//   grov   – 1024 m-rutor med 16 m upplösning ut till horisonten
//   vegetation – en instansierad uppsättning per storcell i det fina området,
//                glesare i den yttre ringen
import * as THREE from 'three';
import { createTerrainMaterial } from './terrainMaterial.js';
import { createVegAssets } from './vegAssets.js';
import { createTownAssets } from './townAssets.js';
import { VEG_TYPES, TOWN_CATS } from './chunkgen.js';
import { sitesNear } from './towns.js';
import { Solids } from './solids.js';
import { STYLE } from '../style.js';

export const BIG = 1024;
const FINE = 512;     // fina rutor: 4 st per storcell
const FINE_R = 2;     // storceller runt planet med fin terräng och vegetation
const COARSE_SEG = 64;
const COARSE_R = 10;  // ut till cirka 10 km

export class WorldStreamer {
  constructor(parent, { workers } = {}) {
    this.parent = parent;
    this.origin = { value: new THREE.Vector3() };
    this.material = createTerrainMaterial(this.origin);
    this.veg = createVegAssets();
    this.night = { value: 0 };
    this.town = createTownAssets(this.night);
    this.solids = new Solids();
    this.items = new Map();   // nyckel -> { mesh | meshes, stale }
    this.queue = [];          // väntande jobb
    this.inflight = new Map(); // id -> jobb
    this.ready = [];          // färdiga resultat att lägga in
    this.nextId = 1;
    this.cell = null;
    this.stats = { built: 0, lastMs: 0 };
    const n = workers ?? Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 1));
    this.pool = [];
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      w.busy = false;
      w.onmessage = (e) => this.onResult(w, e.data);
      this.pool.push(w);
    }
  }

  // Vilka bitar ska finnas när planet står i storcell (bx, bz)?
  desired(bx, bz) {
    const want = new Map();
    for (let dz = -COARSE_R; dz <= COARSE_R; dz++) {
      for (let dx = -COARSE_R; dx <= COARSE_R; dx++) {
        const cx = bx + dx, cz = bz + dz;
        const r = Math.max(Math.abs(dx), Math.abs(dz));
        if (r <= FINE_R) {
          const seg = r <= 1 ? 128 : 64;
          for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
            const fx = cx * 2 + i, fz = cz * 2 + j;
            want.set(`f:${fx}:${fz}:${seg}`, { kind: 'chunk', x0: fx * FINE, z0: fz * FINE, size: FINE, seg, prio: r * 10 + Math.hypot(i - 0.5, j - 0.5) });
          }
          const density = r <= 1 ? 1 : 0.45;
          want.set(`v:${cx}:${cz}:${density}`, { kind: 'veg', x0: cx * BIG, z0: cz * BIG, size: BIG, seed: hashCell(cx, cz), density, prio: r * 10 + 5 });
        } else {
          // Mitten av horisonten först, kanterna sist
          want.set(`c:${cx}:${cz}`, { kind: 'chunk', x0: cx * BIG, z0: cz * BIG, size: BIG, seg: r > 6 ? 32 : COARSE_SEG, prio: 20 + r * 10 });
        }
      }
    }
    // Orter inom 8,5 km
    const fx = (bx + 0.5) * BIG, fz = (bz + 0.5) * BIG;
    for (const s of sitesNear(fx, fz, 8500)) {
      want.set(`t:${s.i}:${s.j}`, { kind: 'town', i: s.i, j: s.j, prio: 12 + Math.hypot(s.x - fx, s.z - fz) / 400 });
    }
    return want;
  }

  update(focus) {
    const bx = Math.floor(focus.x / BIG), bz = Math.floor(focus.z / BIG);
    if (!this.cell || this.cell.x !== bx || this.cell.z !== bz) {
      this.cell = { x: bx, z: bz };
      const want = (this.want = this.desired(bx, bz));
      for (const [key, it] of this.items) it.stale = !want.has(key);
      this.queue = [];
      const inflightKeys = new Set([...this.inflight.values()].map((j) => j.key));
      for (const [key, job] of want) {
        if (this.items.has(key) || inflightKeys.has(key)) continue;
        this.queue.push({ ...job, key });
      }
      this.queue.sort((a, b) => a.prio - b.prio);
    }
    this.dispatch();
    this.integrate(4);
    // Ta bort inaktuella bitar först när ersättarna är på plats
    if (!this.queue.length && !this.inflight.size && !this.ready.length) {
      for (const [key, it] of this.items) if (it.stale) this.remove(key);
    }
  }

  get pending() { return this.queue.length + this.inflight.size + this.ready.length; }

  dispatch() {
    for (const w of this.pool) {
      if (w.busy || !this.queue.length) continue;
      const job = this.queue.shift();
      job.id = this.nextId++;
      job.t = performance.now();
      this.inflight.set(job.id, job);
      w.busy = true;
      const { key, prio, t, ...msg } = job;
      w.postMessage(msg);
    }
  }

  onResult(w, data) {
    w.busy = false;
    const job = this.inflight.get(data.id);
    this.inflight.delete(data.id);
    if (job) {
      this.stats.lastMs = performance.now() - job.t;
      this.ready.push({ job, data });
    }
    this.dispatch();
  }

  // Lägg in färdiga bitar i scenen, men högst en tidsbudget per bild
  integrate(budgetMs) {
    const t0 = performance.now();
    while (this.ready.length && performance.now() - t0 < budgetMs) {
      const { job, data } = this.ready.shift();
      if (this.items.has(job.key) || !this.want.has(job.key)) continue;
      if (job.kind === 'chunk') this.addChunk(job, data);
      else if (job.kind === 'town') this.addTown(job, data);
      else this.addVeg(job, data);
      this.stats.built++;
    }
  }

  addChunk(job, d) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(d.col, 3));
    geo.setAttribute('rock', new THREE.BufferAttribute(d.rk, 3));
    geo.setAttribute('ao', new THREE.BufferAttribute(d.ao, 1));
    geo.setAttribute('wall', new THREE.BufferAttribute(d.wall, 1));
    geo.setIndex(new THREE.BufferAttribute(d.idx, 1));
    const s = job.size / 2;
    const midY = (d.minY + d.maxY) / 2;
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(0, d.minY, 0), new THREE.Vector3(job.size, d.maxY, job.size));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(s, midY, s), Math.hypot(s, s, (d.maxY - d.minY) / 2));
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.position.set(job.x0, 0, job.z0);
    mesh.receiveShadow = true;
    // Med långa skuggor kastar den fina terrängen skugga (klippväggar över ravinbotten)
    mesh.castShadow = STYLE.farShadows && job.size === FINE;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.parent.add(mesh);
    this.items.set(job.key, { mesh, stale: false });
  }

  addVeg(job, d) {
    const meshes = [];
    for (const type of VEG_TYPES) {
      const { mats, cols, count } = d.veg[type];
      if (!count) continue;
      const a = this.veg[type];
      const im = new THREE.InstancedMesh(a.geo, a.mat, count);
      im.instanceMatrix = new THREE.InstancedBufferAttribute(mats, 16);
      im.instanceColor = new THREE.InstancedBufferAttribute(cols, 3);
      im.userData.vegType = type;
      im.position.set(job.x0, 0, job.z0);
      im.castShadow = a.shadow;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      im.matrixAutoUpdate = false;
      im.updateMatrix();
      this.parent.add(im);
      meshes.push(im);
    }
    this.items.set(job.key, { meshes, stale: false });
    // Låt trädklippningen indexera cellens träd
    const byType = {};
    meshes.forEach((m) => { byType[m.userData.vegType] = m; });
    this.onVeg?.(job.key, byType, job.x0, job.z0);
  }

  addTown(job, d) {
    const meshes = [];
    const t = d.town;
    if (t) {
      for (const cat of TOWN_CATS) {
        const { mats, cols, count } = t.cats[cat];
        if (!count) continue;
        const a = this.town[cat];
        const im = new THREE.InstancedMesh(a.geo, a.mat, count);
        im.instanceMatrix = new THREE.InstancedBufferAttribute(mats, 16);
        im.instanceColor = new THREE.InstancedBufferAttribute(cols, 3);
        im.position.set(t.cx, 0, t.cz);
        im.castShadow = a.shadow;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        im.matrixAutoUpdate = false;
        im.updateMatrix();
        this.parent.add(im);
        meshes.push(im);
      }
      this.solids.add(job.key, t.colliders, t.cx, t.cz, t.R);
    }
    this.items.set(job.key, { meshes, stale: false });
  }

  remove(key) {
    const it = this.items.get(key);
    if (!it) return;
    this.solids.remove(key);
    if (key.startsWith('v:')) this.onVegRemove?.(key);
    if (it.mesh) { this.parent.remove(it.mesh); it.mesh.geometry.dispose(); }
    if (it.meshes) for (const m of it.meshes) { this.parent.remove(m); m.dispose(); }
    this.items.delete(key);
  }

  setOrigin(x, z) { this.origin.value.set(x, 0, z); }

  // Väntar tills allt runt startpunkten är byggt
  async warmup(focus, onProgress) {
    this.update(focus);
    const total = this.pending;
    while (this.pending > 0) {
      await new Promise((r) => setTimeout(r, 16));
      this.dispatch();
      this.integrate(12);
      onProgress?.(1 - this.pending / total);
    }
  }
}

function hashCell(i, j) {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) % 2147483646;
}
