// Trädklippning: flyg lågt genom en trädkrona så knäcks trädet. Kronan bryts loss
// och faller, en stubbe blir kvar, löv och flisor yr. Stammen är däremot hård:
// går planet in i den under kronan blir det en krasch.
import * as THREE from 'three';
import { matt } from './matt.js';
import { height, WATER_LEVEL } from './world/heightfield.js';

const CELL = 16;

// Kronans form per trädtyp, i trädets egen skala (sx bredd, sy höjd)
export const SHAPES = {
  tree: { crownY: 4.0, crownR: 2.6, crownRY: 1.9, trunkTop: 2.6, trunkR: 0.45 },
  pine: { crownBottom: 1.6, crownTop: 10.0, crownR: 2.7, trunkTop: 1.6, trunkR: 0.4 },
};

// Är punkten (x, y, z) inne i trädets krona? Ren funktion, testas i node.
export function crownHit(t, x, y, z) {
  const dx = x - t.x, dz = z - t.z;
  const s = SHAPES[t.type];
  if (t.type === 'tree') {
    const r = s.crownR * t.sx, ry = s.crownRY * t.sy;
    const dy = y - (t.y + s.crownY * t.sy);
    return (dx * dx + dz * dz) / (r * r) + (dy * dy) / (ry * ry) < 1;
  }
  // Gran: en kon som smalnar uppåt
  const h = y - t.y;
  if (h < s.crownBottom * t.sy || h > s.crownTop * t.sy) return false;
  const k = (h - s.crownBottom * t.sy) / ((s.crownTop - s.crownBottom) * t.sy);
  const r = s.crownR * t.sx * (1 - k);
  return dx * dx + dz * dz < r * r;
}

// Är punkten i stammen under kronan?
export function trunkHit(t, x, y, z) {
  const s = SHAPES[t.type];
  const dx = x - t.x, dz = z - t.z;
  return y > t.y && y < t.y + s.trunkTop * t.sy && dx * dx + dz * dz < (s.trunkR * t.sx) ** 2;
}

const HULL = [[0, 0.3, -4.2], [-5.3, 1, -1], [5.3, 1, -1], [-2.6, 1, -1], [2.6, 1, -1], [0, 0.5, 0], [0, 1.4, 4]];

export class TreeClipper {
  // onClip(antal i följd), onCrash()
  constructor(world, particles, onClip, onCrash) {
    this.world = world;
    this.particles = particles;
    this.onClip = onClip;
    this.onCrash = onCrash;
    this.grid = new Map();
    this.sets = new Map(); // nyckel -> { trees, stumps }
    this.falling = [];
    this.combo = 0;
    this.lastClip = -99;
    this.t = 0;
    this.stumpGeo = new THREE.CylinderGeometry(0.22, 0.34, 1, 6).translate(0, 0.5, 0);
    this.stumpMat = new THREE.MeshStandardMaterial({ color: '#6b4a33', roughness: 1, flatShading: true });
    this.crownGeo = {
      tree: new THREE.IcosahedronGeometry(1, 0).scale(1.3, 0.85, 1.3),
      pine: new THREE.ConeGeometry(1, 2.4, 7).translate(0, 0.4, 0),
    };
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    // Osynliga exemplar som ritas en gång bakom omslaget (warmUp), annars hackar första klippningen
    this.warm = [];
    this.crownMat = matt({ flatShading: true, roughness: 0.9, transparent: true });
    for (const [g, m] of [[this.stumpGeo, this.stumpMat], [this.crownGeo.tree, this.crownMat]]) { const o = new THREE.Mesh(g, m); o.visible = false; o.castShadow = true; world.add(o); this.warm.push(o); }
  }

  // Anropas när en vegetationscell laddas: indexera dess träd
  add(key, meshes, x0, z0) {
    const trees = [];
    for (const type of ['tree', 'pine']) {
      const im = meshes[type];
      if (!im) continue;
      const a = im.instanceMatrix.array;
      for (let i = 0; i < im.count; i++) {
        const o = i * 16;
        const t = {
          type, im, i, key,
          x: x0 + a[o + 12], y: a[o + 13], z: z0 + a[o + 14],
          sx: Math.hypot(a[o], a[o + 1], a[o + 2]), sy: Math.hypot(a[o + 4], a[o + 5], a[o + 6]),
          broken: false,
        };
        trees.push(t);
        const g = Math.floor(t.x / CELL) * 100003 + Math.floor(t.z / CELL);
        let list = this.grid.get(g);
        if (!list) this.grid.set(g, (list = []));
        list.push(t);
      }
    }
    this.sets.set(key, { trees, stumps: [] });
  }

  remove(key) {
    const set = this.sets.get(key);
    if (!set) return;
    for (const t of set.trees) {
      const g = Math.floor(t.x / CELL) * 100003 + Math.floor(t.z / CELL);
      const list = this.grid.get(g);
      if (list) { const k = list.indexOf(t); if (k >= 0) list.splice(k, 1); if (!list.length) this.grid.delete(g); }
    }
    for (const s of set.stumps) this.world.remove(s);
    this.sets.delete(key);
  }

  near(x, z) {
    const out = [];
    const gi = Math.floor(x / CELL), gj = Math.floor(z / CELL);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const list = this.grid.get((gi + di) * 100003 + gj + dj);
      if (list) for (const t of list) if (!t.broken) out.push(t);
    }
    return out;
  }

  update(dt, flight) {
    this.t += dt;
    if (this.t - this.lastClip > 3.5) this.combo = 0;
    this.animate(dt);
    if (flight.crashed || flight.agl > 30) return;
    const trees = this.near(flight.pos.x, flight.pos.z);
    if (!trees.length) return;
    const p = new THREE.Vector3();
    for (const t of trees) {
      let hit = false;
      for (const [hx, hy, hz] of HULL) {
        p.set(hx, hy, hz).applyQuaternion(flight.quat).add(flight.pos);
        if (trunkHit(t, p.x, p.y, p.z)) { this.onCrash(); return; }
        if (crownHit(t, p.x, p.y, p.z)) { hit = true; break; }
      }
      if (hit) this.clip(t, flight);
    }
  }

  clip(t, flight) {
    t.broken = true;
    const color = new THREE.Color();
    t.im.getColorAt(t.i, color);
    t.im.setMatrixAt(t.i, this.zero);
    t.im.instanceMatrix.needsUpdate = true;

    // Stubbe
    const s = SHAPES[t.type];
    const stump = new THREE.Mesh(this.stumpGeo, this.stumpMat);
    stump.position.set(t.x, t.y - 0.1, t.z);
    stump.scale.set(t.sx, s.trunkTop * t.sy * 0.55, t.sx);
    stump.castShadow = true;
    this.world.add(stump);
    this.sets.get(t.key)?.stumps.push(stump);

    // Kronan bryts loss och flyger med i planets riktning
    const mat = this.crownMat.clone(); mat.color.copy(color); mat.onBeforeCompile = this.crownMat.onBeforeCompile;
    const crown = new THREE.Mesh(this.crownGeo[t.type], mat);
    const cy = t.type === 'tree' ? t.y + s.crownY * t.sy : t.y + (s.crownBottom + 2.2) * t.sy;
    crown.position.set(t.x, cy, t.z);
    const size = t.type === 'tree' ? 2.1 * t.sx : 2.6 * t.sx;
    crown.scale.setScalar(size);
    crown.castShadow = true;
    this.world.add(crown);
    const v = flight.vel.clone().multiplyScalar(0.28);
    v.y = 3 + Math.random() * 3;
    this.falling.push({
      mesh: crown, v, spin: new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 6),
      age: 0, landed: false, r: size * 0.7,
    });

    // Löv och flisor
    const at = new THREE.Vector3(t.x, cy, t.z);
    const leaf = '#' + color.clone().multiplyScalar(1.15).getHexString();
    for (let k = 0; k < 46; k++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize();
      this.particles.emit(at.clone().addScaledVector(dir, size * 0.6), dir.multiplyScalar(4 + Math.random() * 7).addScaledVector(flight.vel, 0.2),
        { color: leaf, alpha: 0.85, size: 0.45, grow: 0.4, life: 2.2 + Math.random(), drag: 1.4, gravity: 2.5 });
    }
    for (let k = 0; k < 14; k++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).normalize();
      this.particles.emit(new THREE.Vector3(t.x, t.y + s.trunkTop * t.sy * 0.55, t.z), dir.multiplyScalar(5 + Math.random() * 6),
        { color: '#8a6440', alpha: 0.9, size: 0.3, grow: 0, life: 1.4, drag: 0.8, gravity: 9 });
    }

    // Lite motstånd och en knyck
    flight.vel.multiplyScalar(0.95);
    flight.rate.z += (Math.random() - 0.5) * 1.2;
    flight.rate.x -= 0.15;

    this.combo = this.t - this.lastClip < 3.5 ? this.combo + 1 : 1;
    this.lastClip = this.t;
    this.onClip(this.combo);
  }

  // Fallande kronor: snurrar, faller, studsar lite och tonar bort efter en stund
  animate(dt) {
    for (let k = this.falling.length - 1; k >= 0; k--) {
      const f = this.falling[k];
      f.age += dt;
      const m = f.mesh;
      if (!f.landed) {
        f.v.y -= 9.81 * dt;
        f.v.multiplyScalar(Math.exp(-dt * 0.4));
        m.position.addScaledVector(f.v, dt);
        m.rotation.x += f.spin.x * dt; m.rotation.y += f.spin.y * dt; m.rotation.z += f.spin.z * dt;
        const g = Math.max(height(m.position.x, m.position.z), WATER_LEVEL) + f.r * 0.6;
        if (m.position.y < g) {
          m.position.y = g;
          if (Math.abs(f.v.y) > 3) { f.v.y *= -0.25; f.v.x *= 0.5; f.v.z *= 0.5; f.spin.multiplyScalar(0.4); }
          else f.landed = true;
        }
      }
      if (f.age > 9) m.material.opacity = Math.max(0, 1 - (f.age - 9) / 2);
      if (f.age > 11) {
        this.world.remove(m);
        m.material.dispose();
        this.falling.splice(k, 1);
      }
    }
  }
}
