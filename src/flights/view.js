// Det som syns i världen under en flygning: ringarna, ljuspelaren vid målet, postsäcken
// och pekaren på skärmen som visar vart man ska.
import * as THREE from 'three';
import { ringPool, beamGeo } from '../rings.js';
import { matt } from '../matt.js';
import { STYLE } from '../style.js';
import { height, WATER_LEVEL } from '../world/heightfield.js';

const SEEN = new THREE.Color(1.6, 1.25, 0.8), NEXT = new THREE.Color(3.2, 2.2, 0.9), DONE = new THREE.Color(0.9, 1.6, 1.3), LOST = new THREE.Color(1.8, 0.5, 0.35);
const _p = new THREE.Vector3(), _c = new THREE.Vector3();

export class FlightView {
  constructor(world, camera) {
    this.world = world; this.camera = camera; this.t = 0;
    this.pool = ringPool(12); this.pool.visible = false; world.add(this.pool);
    this.beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.05, 0.6), transparent: true, opacity: 0.1, depthWrite: false, toneMapped: STYLE.light, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, fog: false }));
    this.beam.visible = false; world.add(this.beam);
    this.bag = mailbag(); this.bag.visible = false; world.add(this.bag);
    const el = this.el = document.createElement('div');
    el.id = 'goal';
    el.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 3.5 19 19l-7-3.6L5 19z" fill="currentColor"/></svg><span></span>';
    document.body.appendChild(el);
    this.arrow = el.querySelector('svg'); this.dist = el.querySelector('span');
  }

  begin(run) {
    this.run = run; this.looks = run.def.goals.map(() => ({ c: SEEN, t: null }));
    const g0 = run.def.goals[0], o = new THREE.Object3D(), at = this.pool.position.set(Math.round(g0.x), 0, Math.round(g0.z));
    run.def.goals.forEach((g, k) => {
      const flat = !g.dir;
      o.position.set(g.x - at.x, flat && g.type === 'land' ? g.y + 0.25 : g.y, g.z - at.z);
      o.rotation.set(flat ? Math.PI / 2 : 0, flat ? 0 : Math.atan2(g.dir[0], g.dir[1]), 0);
      o.scale.setScalar(g.mark ? 7 : g.type === 'drop' ? 55 : g.dir ? g.r : 0.001);
      o.updateMatrix(); this.pool.setMatrixAt(k, o.matrix);
    });
    this.pool.count = run.def.goals.length; this.pool.instanceMatrix.needsUpdate = true;
    this.pool.visible = true;
  }
  passed(index, missed) { this.looks[index] = { c: missed ? LOST : DONE, t: this.t }; }
  end() { this.run = null; this.pool.visible = this.beam.visible = false; this.el.classList.remove('show'); }

  drop(flight) {
    this.bag.position.copy(flight.pos); this.bag.position.y -= 2.5;
    this.fall = flight.vel.clone().multiplyScalar(0.6); this.bag.visible = true;
  }

  update(dt, pos) {
    this.t += dt;
    if (this.bag.visible) {
      const b = this.bag.position;
      this.fall.x *= 1 - dt * 0.9; this.fall.z *= 1 - dt * 0.9; this.fall.y += (-7 - this.fall.y) * Math.min(1, dt * 1.6);
      b.addScaledVector(this.fall, dt); this.bag.rotation.z = Math.sin(this.t * 2.2) * 0.16;
      if (b.y < Math.max(height(b.x, b.z), WATER_LEVEL)) this.bag.visible = false;
    }
    const r = this.run;
    if (!r) return;
    const c = this.pool.geometry.attributes.ringC, pulse = 0.75 + 0.25 * Math.sin(this.t * 5), g = r.goal;
    this.looks.forEach((l, k) => {
      let col = l.c, a = 0.35;
      if (k === r.next) { col = NEXT; a = 0.95 * pulse; } else if (l.t != null) a = this.t - l.t < 1.2 ? 0.55 : 0;
      // Samma valv kan komma två gånger, då syns bara det som är på tur
      else if (g.arch && r.def.goals[k].arch === g.arch) a = 0;
      c.setXYZW(k, col.r, col.g, col.b, a);
    });
    c.needsUpdate = true;
    const d = Math.hypot(g.x - pos.x, g.z - pos.z);
    this.beam.visible = d > 160 && !(g.type === 'low' && r.running);
    this.beam.position.set(g.x, Math.max(height(g.x, g.z), WATER_LEVEL), g.z); this.beam.scale.set(3.2, 420, 3.2);
    this.beam.material.opacity = (0.12 + 0.04 * Math.sin(this.t * 1.5)) * (STYLE.light ? 0.5 : 1);
    this.point(g, d, g.type === 'low' && r.running);
  }

  // Pekaren: ovanför målet när det syns, annars en pil i kanten åt rätt håll
  point(g, d, hide) {
    this.el.classList.toggle('show', !hide && d > 130);
    if (hide || d <= 130) return;
    _p.set(g.x, g.y + (g.r && g.dir ? g.r : 0), g.z).add(this.world.position);
    this.camera.updateMatrixWorld();
    _c.copy(_p).applyMatrix4(this.camera.matrixWorldInverse);
    const behind = _c.z > -1; _p.project(this.camera);
    let x = _p.x, y = _p.y, rot = 180;
    if (behind || Math.abs(x) > 0.86 || Math.abs(y) > 0.72) {
      let ax = _c.x, ay = behind ? Math.min(_c.y, 0) * 0.3 : _c.y;
      const n = Math.max(Math.abs(ax) / 0.8, Math.abs(ay) / 0.55, 1e-3); ax /= n; ay /= n;
      rot = Math.atan2(ax * innerWidth, ay * innerHeight) * 180 / Math.PI; x = ax; y = ay;
    }
    this.el.style.transform = `translate(${((x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - y) / 2 * innerHeight).toFixed(1)}px)`;
    this.arrow.style.transform = `rotate(${rot.toFixed(0)}deg)`;
    const t = d > 950 ? `${(d / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(d / 10) * 10} m`;
    if (t !== this.text) this.dist.textContent = this.text = t;
  }
}

function mailbag() {
  const g = new THREE.Group(), cloth = matt({ color: '#f7efe0', side: THREE.DoubleSide, roughness: 0.9 }), red = matt({ color: '#c4302a', side: THREE.DoubleSide, roughness: 0.9 });
  for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(2.4, 5, 6, i * Math.PI / 4, Math.PI / 4, 0, Math.PI / 2.2), i % 2 ? red : cloth); m.position.y = 3; g.add(m); }
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8).scale(1, 1.25, 1), matt({ color: '#b98a55', roughness: 1 }));
  g.add(sack);
  return g;
}
