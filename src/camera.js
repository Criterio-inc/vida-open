// Jaktkamera som hänger efter i svängar, lutar med planet och vidgar bilden med farten.
import * as THREE from 'three';
import { height, WATER_LEVEL } from './world/heightfield.js';

const MODES = ['chase', 'far', 'cockpit'];

export class ChaseCamera {
  constructor(camera) {
    this.cam = camera;
    this.mode = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.shake = 0;
    this.t = 0;
    this.ready = false;
    this.atRest = false; // planet står parkerat: kameran går runt till en vy från sidan
    this.rest = 0;
    this.eye = new THREE.Vector3(0, 0.85, -1.2); // ögats plats i planet i cockpitvyn
  }

  get cockpit() { return MODES[this.mode] === 'cockpit'; }

  // Parkerad hemma: börja direkt i vilovyn
  settle() { this.rest = 1; this.atRest = true; this.ready = false; }

  cycle() { this.mode = (this.mode + 1) % MODES.length; this.ready = false; return MODES[this.mode]; }

  // Kameran räknar i världskoordinater och placeras i renderkoordinater (minus origo)
  update(dt, flight, origin) {
    const o = origin || new THREE.Vector3();
    this.t += dt;
    const q = flight.quat;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const speed = flight.vel.length();
    const velDir = speed > 3 ? flight.vel.clone().divideScalar(speed) : fwd.clone();
    const mode = MODES[this.mode];

    if (mode === 'cockpit') {
      this.pos.copy(this.eye).applyQuaternion(q).add(flight.pos);
      this.look.copy(this.pos).addScaledVector(fwd, 50);
      this.up.copy(up);
      this.cam.position.copy(this.pos).sub(o);
      this.cam.up.copy(this.up);
      this.cam.lookAt(this.look.x - o.x, this.look.y - o.y, this.look.z - o.z);
      this.setFov(dt, 68 + speed * 0.12);
      return;
    }

    const far = mode === 'far';
    // Vilovyn släpper när gasen dras på, lagom fort så att kameran är bakom planet innan det lättar
    this.rest += ((this.atRest && speed < 4 ? 1 : 0) - this.rest) * (1 - Math.exp(-dt * 0.9));
    const rest = this.rest * this.rest * (3 - 2 * this.rest);
    const back = (far ? 30 : 13.5 - rest * 1.7) + speed * (far ? 0.12 : 0.05);
    const lift = far ? 7 : 3.2 - rest * 0.9;
    // Följ en blandning av nosriktning och färdriktning: kameran svänger ut i kurvor
    const dir = fwd.clone().lerp(velDir, 0.55).normalize();
    if (rest > 0.001) dir.applyAxisAngle(this.cam.up.set(0, 1, 0), rest * (0.88 + Math.cos(this.t * 0.1) * 0.3));
    const flatUp = new THREE.Vector3(0, 1, 0);
    const camUp = flatUp.clone().lerp(up, 0.45).normalize();
    const target = flight.pos.clone().addScaledVector(dir, -back).addScaledVector(camUp, lift);

    if (!this.ready) { this.pos.copy(target); this.ready = true; }
    const stiff = 1 - Math.exp(-dt * (far ? 2.2 : 4.0));
    this.pos.lerp(target, stiff);

    // Aldrig under marken
    const g = Math.max(height(this.pos.x, this.pos.z), WATER_LEVEL) + 1.5;
    if (this.pos.y < g) this.pos.y = g;

    const lookTarget = flight.pos.clone().addScaledVector(velDir, (far ? 10 : 18) * (1 - rest * 0.85)).addScaledVector(camUp, 1.2);
    this.look.lerp(lookTarget, 1 - Math.exp(-dt * 10));
    this.up.lerp(camUp, 1 - Math.exp(-dt * 3)).normalize();

    // Skak: stall, lågflyg i hög fart, markrullning
    let s = flight.stalled * 0.35 + Math.min(0.5, (flight.air?.turb ?? 0) * 0.05);
    if (flight.agl < 12 && !flight.onGround) s += (1 - flight.agl / 12) * speed / 400;
    if (flight.onGround) s = s * (1 - rest) + Math.min(0.12, speed / 300);
    this.shake += (s - this.shake) * Math.min(1, dt * 5);
    const sh = this.shake * (flight.assist ? 0.35 : 1); // på en liten skärm stör skakningen
    const jitter = new THREE.Vector3(
      Math.sin(this.t * 37.1) + Math.sin(this.t * 23.3),
      Math.sin(this.t * 31.7) + Math.sin(this.t * 19.9),
      0,
    ).multiplyScalar(sh * 0.12);

    this.cam.position.copy(this.pos).add(jitter).sub(o);
    this.cam.up.copy(this.up);
    this.cam.lookAt(this.look.x - o.x, this.look.y - o.y, this.look.z - o.z);
    this.setFov(dt, 58 + THREE.MathUtils.clamp((speed - 30) * 0.32, 0, 20));
  }

  setFov(dt, f) {
    this.cam.fov += (f - this.cam.fov) * Math.min(1, dt * 2);
    this.cam.updateProjectionMatrix();
  }
}
