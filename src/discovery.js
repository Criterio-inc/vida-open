// Upptäckt: valv att flyga igenom, rutter mellan valv med spökplan,
// landningsplatser med vimplar, spåret du flugit och besökta orter.
// Allt sparas i webbläsaren.
import * as THREE from 'three';
import { archesNear, buildArchMesh, archColliders, insideOpening, toArchLocal } from './world/arches.js';
import { height, WATER_LEVEL } from './world/heightfield.js';
import { createPlaneModel } from './plane/model.js';
import { STYLE } from './style.js';

const KEY = 'vida.save.v1';

export function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.v === 1) return s;
  } catch { /* tom eller trasig sparning */ }
  return { v: 1, arches: {}, pins: [], routes: {}, towns: {}, trail: [], km: 0 };
}

export class Discovery {
  constructor(world, solids, ui) {
    this.world = world;
    this.solids = solids;
    this.ui = ui; // { toast(text, ms), place(name, sub), chime(kind) }
    this.save = loadSave();
    this.loaded = new Map(); // id -> { a, mesh }
    this.t = 0;
    this.scanT = 0;
    this.prevSide = new Map();
    this.last = null; // { id, t }
    this.rec = [];
    this.recT = 0;
    this.trailT = 0;
    this.dirty = false;
    this.saveT = 0;
    this.lastPos = null;

    // Spökplanet
    const g = createPlaneModel();
    g.root.traverse((o) => {
      if (o.isMesh) {
        o.material = new THREE.MeshBasicMaterial({ color: '#eaf2ff', transparent: true, opacity: 0.32, depthWrite: false });
        o.castShadow = false;
      }
    });
    g.root.visible = false;
    world.add(g.root);
    this.ghost = { model: g, path: null, t: 0, route: null };

    // Vimplar för landningsplatser
    this.flags = new THREE.Group();
    world.add(this.flags);
    this.flagGeo = {
      pole: new THREE.CylinderGeometry(0.12, 0.12, 7, 6).translate(0, 3.5, 0),
      cloth: (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(3.2, -0.8); s.lineTo(0, -1.6); s.lineTo(0, 0); return new THREE.ShapeGeometry(s).translate(0.12, 6.9, 0); })(),
    };
    this.flagMat = { pole: new THREE.MeshStandardMaterial({ color: '#f2efe8' }), cloth: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.55, 0.25), side: THREE.DoubleSide, toneMapped: STYLE.light }) };
    for (const p of this.save.pins) this.addFlag(p);
  }

  persist() { this.dirty = true; }
  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    try { localStorage.setItem(KEY, JSON.stringify(this.save)); } catch {
      // Fullt: släng de äldsta rutterna och försök igen
      const keys = Object.keys(this.save.routes).sort((a, b) => this.save.routes[a].at - this.save.routes[b].at);
      for (const k of keys.slice(0, Math.ceil(keys.length / 2))) delete this.save.routes[k];
      try { localStorage.setItem(KEY, JSON.stringify(this.save)); } catch { /* ge upp tyst */ }
    }
  }

  addFlag(p) {
    const f = new THREE.Group();
    f.add(new THREE.Mesh(this.flagGeo.pole, this.flagMat.pole));
    const cloth = new THREE.Mesh(this.flagGeo.cloth, this.flagMat.cloth);
    f.add(cloth);
    f.position.set(p.x, p.y, p.z);
    f.userData.cloth = cloth;
    this.flags.add(f);
  }

  // Ladda valv inom 8 km, släpp dem längre bort
  scan(focus) {
    const near = archesNear(focus.x, focus.z, 8000);
    const ids = new Set(near.map((a) => a.id));
    for (const a of near) {
      if (this.loaded.has(a.id)) continue;
      const mesh = buildArchMesh(a);
      this.world.add(mesh);
      this.solids.add('arch:' + a.id, archColliders(a), a.x, a.z, a.span);
      this.loaded.set(a.id, { a, mesh });
    }
    for (const [id, it] of this.loaded) {
      if (ids.has(id)) continue;
      this.world.remove(it.mesh);
      it.mesh.geometry.dispose();
      this.solids.remove('arch:' + id);
      this.loaded.delete(id);
      this.prevSide.delete(id);
    }
  }

  update(dt, flight, windBase) {
    this.t += dt;
    const p = flight.pos;
    this.scanT -= dt;
    if (this.scanT <= 0) { this.scanT = 1.5; this.scan(p); }

    // Spåret och sträckan
    if (this.lastPos) {
      const d = Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z);
      if (d < 200) this.save.km += d / 1000;
    }
    this.lastPos = { x: p.x, z: p.z };
    this.trailT -= dt;
    if (this.trailT <= 0 && !flight.onGround) {
      this.trailT = 2;
      const tr = this.save.trail;
      const lastT = tr[tr.length - 1];
      if (!lastT || Math.hypot(lastT[0] - p.x, lastT[1] - p.z) > 60) {
        tr.push([Math.round(p.x), Math.round(p.z)]);
        if (tr.length > 6000) tr.splice(0, 1000);
        this.persist();
      }
    }

    // Inspelning för rutter (10 Hz)
    this.recT -= dt;
    if (this.recT <= 0) {
      this.recT = 0.1;
      this.rec.push([+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1), +flight.quat.x.toFixed(3), +flight.quat.y.toFixed(3), +flight.quat.z.toFixed(3), +flight.quat.w.toFixed(3)]);
      if (this.rec.length > 1500) this.rec.shift();
    }

    // Genomflygning av valv
    for (const [id, { a }] of this.loaded) {
      const l = toArchLocal(a, p.x, p.z);
      if (Math.abs(l.u) > a.span || Math.abs(l.v) > 120) { this.prevSide.delete(id); continue; }
      const side = Math.sign(l.v);
      const prev = this.prevSide.get(id);
      this.prevSide.set(id, side);
      if (prev && side && prev !== side && insideOpening(a, l.u, p.y - a.base)) this.passed(a);
    }

    this.updateGhost(dt);

    // Vimplarna fladdrar i vinden
    const wa = Math.atan2(windBase.z, windBase.x);
    for (const f of this.flags.children) f.rotation.y = -wa + Math.sin(this.t * 3 + f.position.x) * 0.15;

    this.saveT -= dt;
    if (this.saveT <= 0) { this.saveT = 5; this.flush(); }
  }

  passed(a) {
    const first = !this.save.arches[a.id];
    if (first) {
      this.save.arches[a.id] = { name: a.name, x: Math.round(a.x), z: Math.round(a.z), at: Date.now() };
      this.persist();
    }
    this.ui.chime(first ? 'found' : 'pass');
    this.ui.score?.(first ? 500 : 200, first ? 'Nytt valv' : 'Valv');
    const count = Object.keys(this.save.arches).length;
    let sub = first ? `nytt valv · ${count} funna` : 'igen';

    // Rutt från förra valvet
    const prev = this.last;
    if (prev && prev.id !== a.id && this.t - prev.t < 150) {
      const key = `${prev.id}>${a.id}`;
      const time = this.t - prev.t;
      const best = this.save.routes[key];
      const n = Math.round(time / 0.1) + 1;
      const path = this.rec.slice(-n);
      if (!best || time < best.time) {
        this.save.routes[key] = { from: prev.name, to: a.name, time, path, at: Date.now() };
        this.persist();
        sub = `${prev.name} → ${a.name} · ${time.toFixed(1)} s${best ? ' · nytt rekord' : ''}`;
      } else {
        sub = `${prev.name} → ${a.name} · ${time.toFixed(1)} s · rekord ${best.time.toFixed(1)} s`;
      }
    }
    this.ui.place(a.name, sub);
    this.last = { id: a.id, name: a.name, t: this.t };
    this.startGhost(a.id);
  }

  // Finns en sparad rutt från det här valvet? Låt spöket flyga den.
  startGhost(fromId) {
    let best = null;
    for (const [key, r] of Object.entries(this.save.routes)) {
      if (!key.startsWith(fromId + '>')) continue;
      if (!best || r.at > best.at) best = r;
    }
    if (this.quiet || !best || !best.path?.length) { this.ghost.path = null; this.ghost.model.root.visible = false; return; }
    this.ghost.path = best.path;
    this.ghost.t = 0;
    this.ghost.route = best;
    this.ghost.model.root.visible = true;
  }

  updateGhost(dt) {
    const g = this.ghost;
    if (this.quiet && g.path) { g.path = null; g.model.root.visible = false; } // Flyg fritt
    if (!g.path) return;
    g.t += dt;
    const f = g.t / 0.1;
    const i = Math.floor(f);
    if (i >= g.path.length - 1) { g.path = null; g.model.root.visible = false; return; }
    const a = g.path[i], b = g.path[i + 1], k = f - i;
    const r = g.model.root;
    r.position.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
    const qa = new THREE.Quaternion(a[3], a[4], a[5], a[6]), qb = new THREE.Quaternion(b[3], b[4], b[5], b[6]);
    r.quaternion.copy(qa).slerp(qb, k);
    g.model.update(dt, 40, 0);
  }

  // Anropas vid varje mjuk landning. Ovanliga platser blir vimplar.
  landed(flight, solid) {
    const p = flight.pos;
    const ground = p.y - 1.75;
    const th = height(p.x, p.z);
    let kind = null;
    if (solid) kind = th < ground - 15 ? 'Brolandning' : 'Taklandning';
    else if (ground > 620) kind = 'Fjälltopp';
    else if (Math.abs(ground - WATER_LEVEL) < 3 && (height(p.x + 25, p.z) < WATER_LEVEL || height(p.x - 25, p.z) < WATER_LEVEL || height(p.x, p.z + 25) < WATER_LEVEL || height(p.x, p.z - 25) < WATER_LEVEL)) kind = 'Strandlandning';
    else {
      // Mesa eller platå: tydligt högre än omgivningen runt omkring
      let lower = 0;
      for (let k = 0; k < 8; k++) { const ang = k / 8 * Math.PI * 2; if (height(p.x + Math.cos(ang) * 90, p.z + Math.sin(ang) * 90) < ground - 25) lower++; }
      if (lower >= 5) kind = 'Mesatopp';
    }
    if (!kind) return null;
    if (this.save.pins.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 150)) return null;
    const pin = { x: Math.round(p.x), y: +ground.toFixed(1), z: Math.round(p.z), kind, at: Date.now() };
    this.save.pins.push(pin);
    this.addFlag(pin);
    this.persist();
    this.ui.chime('found');
    this.ui.score?.(300, kind);
    this.ui.place(kind, `ny landningsplats · ${this.save.pins.length} totalt`);
    return pin;
  }

  visitTown(site, name) {
    if (this.save.towns[site.id]) return;
    this.save.towns[site.id] = { name, x: Math.round(site.x), z: Math.round(site.z), kind: site.kind, at: Date.now() };
    this.persist();
  }
}
