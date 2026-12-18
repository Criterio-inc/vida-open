// Fågelflockar som glider runt en punkt nära planet. Måsar vid vatten,
// mörka fåglar annars. De flyr om planet kommer för nära.
import * as THREE from 'three';
import { height, WATER_LEVEL } from './world/heightfield.js';

const FLOCKS = 5, PER = 14;

export class Birds {
  constructor(world) {
    // En fågel: kropp och två vingar som slår i skuggningen
    const g = new THREE.BufferGeometry();
    const pos = [
      0, 0, -0.35, -1, 0.05, 0.15, 0, 0, 0.25,
      0, 0, -0.35, 0, 0, 0.25, 1, 0.05, 0.15,
    ];
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('wing', new THREE.Float32BufferAttribute([0, 1, 0, 0, 0, 1], 1));
    g.computeVertexNormals();
    this.time = { value: 0 };
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float wing;\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
float ph = float(gl_InstanceID) * 1.7;
float flap = sin(uTime * 9.0 + ph) * step(0.0, sin(uTime * 0.6 + ph * 0.3) + 0.3);
transformed.y += wing * flap * 0.7;`);
    };
    this.mesh = new THREE.InstancedMesh(g, mat, FLOCKS * PER);
    this.mesh.frustumCulled = false;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(FLOCKS * PER * 3), 3);
    world.add(this.mesh);
    this.flocks = [];
    for (let f = 0; f < FLOCKS; f++) {
      const birds = [];
      for (let b = 0; b < PER; b++) birds.push({ r: 8 + Math.random() * 26, ph: Math.random() * 6.28, sp: 0.25 + Math.random() * 0.25, dy: (Math.random() - 0.5) * 10, s: 1.1 + Math.random() * 0.6 });
      this.flocks.push({ c: new THREE.Vector3(1e9, 0, 0), v: new THREE.Vector3(), birds, sea: false, scare: 0 });
    }
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
  }

  place(f, focus, fwd) {
    // Ny flock en bit framför planet, åt sidan
    const ang = Math.atan2(fwd.x, fwd.z) + (Math.random() - 0.5) * 2.2;
    const d = 500 + Math.random() * 1100;
    const x = focus.x + Math.sin(ang) * d, z = focus.z + Math.cos(ang) * d;
    const g = height(x, z);
    f.sea = g < WATER_LEVEL + 1;
    f.c.set(x, Math.max(g, WATER_LEVEL) + 30 + Math.random() * 110, z);
    f.v.set(Math.random() - 0.5, 0, Math.random() - 0.5).normalize().multiplyScalar(6);
    const col = f.sea ? new THREE.Color('#f2f0ea') : new THREE.Color('#2a2622');
    for (let b = 0; b < PER; b++) this.mesh.instanceColor.setXYZ(this.flocks.indexOf(f) * PER + b, col.r, col.g, col.b);
    this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt, focus, fwd, planePos) {
    this.time.value += dt;
    let i = 0;
    for (const f of this.flocks) {
      if (f.c.distanceTo(focus) > 2600) this.place(f, focus, fwd);
      // Långsam vandring och flykt från planet
      const toPlane = f.c.clone().sub(planePos);
      const d = toPlane.length();
      if (d < 140) { f.scare = 1; f.v.addScaledVector(toPlane.normalize(), dt * 30); }
      f.scare = Math.max(0, f.scare - dt * 0.2);
      f.v.x += (Math.random() - 0.5) * dt * 2; f.v.z += (Math.random() - 0.5) * dt * 2;
      f.v.clampLength(0, 6 + f.scare * 14);
      f.c.addScaledVector(f.v, dt);
      const g = Math.max(height(f.c.x, f.c.z), WATER_LEVEL);
      f.c.y += ((g + 60) - f.c.y) * dt * 0.05 * (f.c.y < g + 25 ? 4 : 1);
      for (const b of f.birds) {
        b.ph += dt * b.sp * (1 + f.scare);
        const x = f.c.x + Math.cos(b.ph) * b.r, z = f.c.z + Math.sin(b.ph) * b.r;
        const y = f.c.y + b.dy + Math.sin(b.ph * 2) * 2;
        // Nosen längs banan (tangent till cirkeln) och lite lutning inåt
        this.e.set(0, Math.PI - b.ph, -0.35);
        this.q.setFromEuler(this.e);
        this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(b.s, b.s, b.s));
        this.mesh.setMatrixAt(i++, this.m);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
