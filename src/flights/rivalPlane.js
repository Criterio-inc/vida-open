// Rivalen i världen: ett blått plan som följer dig till starten och sedan flyger sin egen väg på tid.
import * as THREE from 'three';
import { createPlaneModel } from '../plane/model.js';
import { rivalPath, rivalTime, onPath, lead, RIVAL } from './rival.js';
import { height, WATER_LEVEL } from '../world/heightfield.js';

const SIDE = 15; // meter till höger om dig före starten
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _f = new THREE.Vector3();
const ease = (x) => { const t = THREE.MathUtils.clamp(x, 0, 1); return t * t * (3 - 2 * t); };

export class RivalPlane {
  constructor(world, camera) {
    this.world = world; this.camera = camera;
    this.model = createPlaneModel('#2f5f94');
    this.root = this.model.root; this.root.visible = false; world.add(this.root);
    this.at = { pos: new THREE.Vector3(), dir: new THREE.Vector3(), bank: 0 };
    this.start = new THREE.Vector3(); this.drift = new THREE.Vector3();
    const tag = this.tag = document.createElement('div'); tag.id = 'rival'; tag.textContent = RIVAL; document.body.appendChild(tag);
  }

  begin(def, medal) {
    this.time = rivalTime(def.id, medal);
    this.path = this.time ? rivalPath(def) : null;
    this.t = null; this.wag = 0; this.root.visible = !!this.path; this.fresh = true;
  }
  leave() { this.path = null; this.root.visible = false; this.tag.classList.remove('show'); }
  lead(index, mine) { return this.path ? lead(this.path, this.time, index, mine) : null; }
  salute() { this.wag = 2.4; } // vippar på vingarna när du vann

  // time: klockan, eller null innan den startat. mine: ditt plan.
  update(dt, time, mine, night) {
    if (!this.path) return;
    const a = this.at, r = this.root;
    if (this.t === null) this.beside(dt, mine);
    if (time !== null && this.t === null) { this.t = 0; this.start.copy(r.position); this.drift.copy(mine.vel); this.q0 = r.quaternion.clone(); }
    if (this.t !== null) {
      this.t += dt;
      const p = this.path, s = p.from + (p.end - p.from) * this.t / this.time;
      if (s >= p.length - 5) { this.leave(); return; }
      onPath(p, s, a);
      if (this.wag > 0) { this.wag -= dt; a.bank += Math.sin(this.wag * 7) * 0.45 * Math.min(1, this.wag); }
      // Glid från platsen bredvid dig till den egna vägen
      const w = ease(this.t / 5);
      _q.setFromEuler(_e.set(Math.asin(a.dir.y) + 0.04, Math.atan2(-a.dir.x, -a.dir.z), -a.bank, 'YXZ'));
      this.start.addScaledVector(this.drift, dt);
      r.position.lerpVectors(this.start, a.pos, w); r.quaternion.copy(this.q0).slerp(_q, w);
      r.position.y = Math.max(r.position.y, Math.max(height(r.position.x, r.position.z), WATER_LEVEL) + 1.75);
    }
    this.model.update(dt, this.t === null && mine.onGround ? mine.rpm : 42, night, { ground: this.t === null && mine.onGround, pitch: 0, roll: THREE.MathUtils.clamp(a.bank * 0.4, -1, 1), yaw: 0 });
    this.label(mine.pos);
  }

  // Före starten: på banan snett framför dig, i luften vid din sida
  beside(dt, m) {
    const yaw = _e.setFromQuaternion(m.quat, 'YXZ').y, ahead = m.onGround ? 17 : 6, side = m.onGround ? 8 : SIDE;
    _f.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    _p.copy(m.pos).addScaledVector(_f, ahead); _p.x += -_f.z * side; _p.z += _f.x * side;
    const floor = Math.max(height(_p.x, _p.z), WATER_LEVEL) + (m.onGround ? 1.75 : 6);
    _p.y = m.onGround ? floor : Math.max(_p.y, floor);
    const k = this.fresh ? 1 : Math.min(1, dt * 6);
    if (this.fresh) this.root.position.copy(_p); else this.root.position.addScaledVector(m.vel, dt).lerp(_p, k);
    this.root.quaternion.slerp(m.quat, k); this.fresh = false; this.at.bank = 0;
  }

  // Namnet ovanför planet
  label(mine) {
    const d = this.root.position.distanceTo(mine);
    _p.copy(this.root.position).add(this.world.position); _p.y += 4 + d * 0.012;
    _f.copy(_p).applyMatrix4(this.camera.matrixWorldInverse);
    const on = _f.z < -2 && d < 1600; this.tag.classList.toggle('show', on);
    if (!on) return;
    _p.project(this.camera);
    this.tag.style.transform = `translate(${((_p.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - _p.y) / 2 * innerHeight).toFixed(1)}px)`;
  }
}
