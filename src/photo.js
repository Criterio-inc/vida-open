// Fotoläge: spelet står still, kameran kretsar fritt runt planet,
// fyra filter och en knapp som sparar bilden.
import * as THREE from 'three';
import { MOBILE } from './style.js';

export const FILTERS = [
  { name: 'Naturlig', sat: 1.06, tint: 0.12, grain: 0.035, vignette: 0.3, lift: 0 },
  { name: 'Film', sat: 0.92, tint: 0.22, grain: 0.07, vignette: 0.42, lift: 0.05 },
  { name: 'Gyllene', sat: 1.18, tint: 0.35, grain: 0.04, vignette: 0.38, lift: 0.02 },
  { name: 'Svartvit', sat: 0, tint: 0.0, grain: 0.06, vignette: 0.45, lift: 0.03 },
];

export class PhotoMode {
  constructor(camera, grade) {
    this.camera = camera;
    this.grade = grade;
    this.active = false;
    this.yaw = 0; this.pitch = 0.15; this.dist = 18;
    this.filter = 0;
  }

  enter(flight, chaseCam) {
    this.active = true;
    // Börja där jaktkameran står
    const off = chaseCam.pos.clone().sub(flight.pos);
    this.dist = THREE.MathUtils.clamp(off.length(), 8, 60);
    this.yaw = Math.atan2(off.x, off.z);
    this.pitch = Math.asin(THREE.MathUtils.clamp(off.y / (off.length() || 1), -0.9, 1.3));
    document.body.classList.add('photo');
    this.apply();
  }
  exit() {
    this.active = false;
    document.body.classList.remove('photo');
    this.filter = 0;
    this.apply();
  }

  apply() {
    const f = FILTERS[this.filter], u = this.grade.uniforms;
    u.sat.value = f.sat; u.tintAmt.value = f.tint; u.grain.value = f.grain; u.vignette.value = f.vignette; u.lift.value = f.lift;
  }

  update(dt, input, flight, origin) {
    const r = dt * 1.4;
    if (input.has('ArrowLeft')) this.yaw -= r;
    if (input.has('ArrowRight')) this.yaw += r;
    if (input.has('ArrowUp')) this.pitch = Math.min(1.45, this.pitch + r * 0.7);
    if (input.has('ArrowDown')) this.pitch = Math.max(-0.6, this.pitch - r * 0.7);
    if (input.has('ShiftLeft', 'ShiftRight')) this.dist = Math.max(6, this.dist * (1 - dt * 1.2));
    if (input.has('ControlLeft', 'ControlRight')) this.dist = Math.min(220, this.dist * (1 + dt * 1.2));
    for (let k = 0; k < FILTERS.length; k++) if (input.took('Digit' + (k + 1))) { this.filter = k; this.apply(); return FILTERS[k].name; }
    const p = flight.pos;
    const cp = new THREE.Vector3(
      p.x + Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist,
      p.y + Math.sin(this.pitch) * this.dist,
      p.z + Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist,
    );
    this.camera.position.set(cp.x - origin.x, cp.y, cp.z - origin.z);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(p.x - origin.x, p.y + 0.5, p.z - origin.z);
    this.camera.fov = 50; this.camera.updateProjectionMatrix();
    return null;
  }

  // Spara bilden som PNG i webbläsaren
  snap(renderer, render) {
    render();
    renderer.domElement.toBlob((blob) => {
      if (!blob) return;
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const name = `vidvinge-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`;
      // På telefonen kommer delningsrutan upp, med Spara bild
      const file = new File([blob], name, { type: 'image/png' });
      if (MOBILE && navigator.canShare?.({ files: [file] })) { navigator.share({ files: [file] }).catch(() => {}); return; }
      const a = document.createElement('a');
      a.download = name;
      a.href = URL.createObjectURL(blob);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, 'image/png');
  }
}
