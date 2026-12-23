// Flygfysik: verklig lyftkraft, motstånd och stall, men styrningen är
// hastighetsstyrd och dämpad så att planet känns mjukt och förutsägbart.
// Lokala axlar: höger +X, upp +Y, nos -Z.
import * as THREE from 'three';
import { height, WATER_LEVEL } from '../world/heightfield.js';
import { judgeTouchdown, hullReason } from './landing.js';
import { assistRates } from './assist.js';

const RHO = 1.225, S = 16, MASS = 1050, G = 9.81;
const CL0 = 0.25, CLA = 5.0, STALL = 0.27, CD0 = 0.028, K = 0.045;
const T_MAX = 4200, V_PROP = 120;
const GEAR = 1.75;

const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _a = new THREE.Vector3();
const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _fwd = new THREE.Vector3();
const _tipL = new THREE.Vector3(), _tipR = new THREE.Vector3(), _wL = new THREE.Vector3(), _wR = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _e = new THREE.Euler();

export class Flight {
  constructor() {
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.rate = new THREE.Vector3(); // pitch (nos upp +), yaw (höger +), roll (höger +)
    this.wind = new THREE.Vector3();
    this.windField = null;
    this.air = { turb: 0, lift: 0, lee: 0, slope: 0 };
    this.rollGust = 0;
    this.throttle = 0.7;
    this.rpm = 0;
    this.onGround = false;
    this.stalled = 0;
    this.gLoad = 1;
    this.alpha = 0;
    this.airspeed = 0;
    this.agl = 100;
    this.wingDrop = 0;
    this.events = [];
    this.assist = false; // flyghjälp: spaken anger läge i stället för rörelse (telefonen)
  }

  // parked: planet står på marken y med motorn på tomgång
  reset({ x, y, z, heading, speed = 48, parked = false }) {
    this.pos.set(x, parked ? y + GEAR : y, z);
    this.quat.setFromEuler(_e.set(0, heading, 0, 'YXZ'));
    _fwd.set(0, 0, -1).applyQuaternion(this.quat);
    this.vel.copy(_fwd).multiplyScalar(speed);
    this.rate.set(0, 0, 0);
    this.onGround = parked;
    this.stalled = 0;
    this.throttle = parked ? 0 : 0.7;
    this.airTime = 0;
    this.takeoff = false;
  }

  snapshot() {
    return { pos: this.pos.clone(), vel: this.vel.clone(), quat: this.quat.clone(), throttle: this.throttle };
  }

  restore(s) {
    this.pos.copy(s.pos); this.vel.copy(s.vel); this.quat.copy(s.quat);
    this.throttle = Math.max(s.throttle, 0.6);
    this.rate.set(0, 0, 0);
    this.onGround = false; this.stalled = 0;
  }

  axes() {
    _right.set(1, 0, 0).applyQuaternion(this.quat);
    _up.set(0, 1, 0).applyQuaternion(this.quat);
    _fwd.set(0, 0, -1).applyQuaternion(this.quat);
  }

  get bank() { this.axes(); return -Math.asin(THREE.MathUtils.clamp(_right.y, -1, 1)); }
  get pitchAngle() { this.axes(); return Math.asin(THREE.MathUtils.clamp(_fwd.y, -1, 1)); }

  step(dt, input) {
    this.throttle = THREE.MathUtils.clamp(this.throttle + (input.throttleDelta || 0) * dt * 0.45, 0, 1);
    // Gasreglaget på pekskärmen anger ett läge som motorn glider mot
    if (input.throttleSet != null && !input.throttleDelta) this.throttle += (input.throttleSet - this.throttle) * Math.min(1, dt * 2.5);
    this.rpm += (this.throttle * 45 + 6 - this.rpm) * Math.min(1, dt * 2.5);
    this.axes();

    // Luftens hastighet i planets ram
    // Luften runt planet: mitten plus vingspetsarna för rullande byar
    if (this.windField) {
      this.windField.sample(this.pos.x, this.pos.y, this.pos.z, this.wind, this.air);
      const tl = _tipL.set(-5.3, 1, -1).applyQuaternion(this.quat).add(this.pos);
      const tr = _tipR.set(5.3, 1, -1).applyQuaternion(this.quat).add(this.pos);
      const wl = this.windField.sample(tl.x, tl.y, tl.z, _wL).y;
      const wr = this.windField.sample(tr.x, tr.y, tr.z, _wR).y;
      this.rollGust = wl - wr;
    }
    const vRel = _v.copy(this.vel).sub(this.wind);
    const V = vRel.length();
    this.airspeed = V;
    _qi.copy(this.quat).invert();
    const vb = vRel.clone().applyQuaternion(_qi);
    const u = -vb.z;
    const alpha = V > 2 ? Math.atan2(-vb.y, Math.max(u, 0.1)) : 0;
    const beta = V > 2 ? Math.atan2(vb.x, Math.max(u, 0.1)) : 0;
    this.alpha = alpha;

    // Lyftkoefficient med mjukt stall
    let cl;
    const stallNeg = -0.22;
    if (alpha > STALL) cl = (CL0 + CLA * STALL) * Math.max(0.42, 1 - (alpha - STALL) * 2.8);
    else if (alpha < stallNeg) cl = (CL0 + CLA * stallNeg) * Math.max(0.4, 1 - (stallNeg - alpha) * 2.8);
    else cl = CL0 + CLA * alpha;
    const isStall = (alpha > STALL || alpha < stallNeg || V < 21) && !this.onGround;
    this.stalled = isStall ? Math.min(1, this.stalled + dt * 3) : Math.max(0, this.stalled - dt * 2);

    const q = 0.5 * RHO * V * V;
    const force = _f.set(0, -MASS * G, 0);
    if (V > 0.5) {
      const vDir = vRel.clone().divideScalar(V);
      const liftDir = new THREE.Vector3().crossVectors(_right, vDir).normalize();
      const L = q * S * cl;
      force.addScaledVector(liftDir, L);
      const cd = CD0 + K * cl * cl + Math.abs(beta) * 0.25 + this.stalled * 0.12 + (input.brake && !this.onGround ? 0.05 : 0);
      force.addScaledVector(vDir, -q * S * cd);
      force.addScaledVector(_right, -q * S * 0.5 * beta);
      this.gLoad = L / (MASS * G);
    }
    const thrust = T_MAX * this.throttle * THREE.MathUtils.clamp(1 - V / V_PROP, 0.15, 1);
    force.addScaledVector(_fwd, thrust);

    // Rotation: målvinkelhastigheter + stabilitet, utjämnat
    const eff = THREE.MathUtils.clamp(V / 42, 0.08, 1.35);
    const bank = -Math.asin(THREE.MathUtils.clamp(_right.y, -1, 1));
    // Trim: utan styrning söker planet den anfallsvinkel som bär planet i planflykt,
    // men aldrig nära stall. Låg gas ger då en lugn sjunkande glidning.
    const alphaLevel = THREE.MathUtils.clamp((MASS * G / Math.max(q * S, 1) - CL0) / CLA, -0.04, 0.2);
    let tPitch = input.pitch * 1.0 * eff - (alpha - alphaLevel) * 3.4 * eff;
    // I låg fart faller nosen av egen vikt
    const lowSpeed = THREE.MathUtils.clamp(1 - V / 26, 0, 1);
    tPitch -= lowSpeed * (0.5 + 0.5 * Math.sin(this.pitchAngle) + 0.4) * 1.3;
    let tRoll = input.roll * 1.45 * eff;
    if (Math.abs(input.roll) < 0.05 && Math.abs(bank) < 1.45 && !isStall) tRoll += -bank * 0.75 * eff;
    // Olika vertikalvind under vingarna rullar planet
    if (!this.onGround) tRoll += this.rollGust * 0.16 * Math.min(1, eff);
    let tYaw = beta * 2.6 * eff + input.yaw * 0.55 * eff;
    // Koordinerad sväng: nosen följer kurvan
    if (V > 10) tYaw += Math.sin(bank) * Math.cos(this.pitchAngle) * G / V * 0.3;

    if (isStall && !this.onGround) {
      if (!this.wingDrop) this.wingDrop = Math.random() < 0.5 ? -1 : 1;
      // Alldeles över marken sjunker planet rakt igenom i stället för att tappa en vinge,
      // annars slutar varje försök att flyta ut med en vingspets i sanden
      tRoll += this.wingDrop * 1.2 * this.stalled * THREE.MathUtils.clamp((this.agl - 3) / 7, 0, 1);
      tPitch -= 0.7 * this.stalled;
    } else this.wingDrop = 0;

    if (this.assist && !this.onGround) {
      const climb = Math.asin(THREE.MathUtils.clamp(this.vel.y / Math.max(V, 5), -1, 1));
      const r = assistRates({ pitch: input.pitch, roll: input.roll, speed: V, bank, climb, alpha, throttle: this.throttle, agl: this.agl, sinceTakeoff: this.takeoff ? this.airTime : 99, q, S, mass: MASS, cl0: CL0, cla: CLA });
      tRoll = r.roll + this.rollGust * 0.05;
      tPitch = r.pitch;
      tYaw = r.yaw + beta * 2.6 * eff;
    }

    if (this.onGround) {
      tRoll = 0;
      tYaw = input.roll * 0.7 * THREE.MathUtils.clamp(V / 8, 0, 1) + input.yaw * 0.5;
      tPitch = V > 24 ? this.nose(input, V) * 0.5 : 0;
    }

    const k = Math.min(1, dt * 7);
    this.rate.x += (tPitch - this.rate.x) * k;
    this.rate.y += (tYaw - this.rate.y) * k;
    this.rate.z += (tRoll - this.rate.z) * k;

    // Integrera
    this.vel.addScaledVector(force, dt / MASS);
    this.pos.addScaledVector(this.vel, dt);
    _a.set(this.rate.x, -this.rate.y, -this.rate.z).multiplyScalar(dt);
    const ang = _a.length();
    if (ang > 1e-6) {
      _q.setFromAxisAngle(_a.divideScalar(ang), ang);
      this.quat.multiply(_q).normalize();
    }

    this.groundContact(dt, input);
  }

  // Med flyghjälp lyfter planet själv när gasen är i och farten räcker
  nose(input, V) { return this.assist && V > 28 && this.throttle > 0.6 ? Math.max(input.pitch, 0.5) : input.pitch; }

  // Ytan under (x, z): terräng, vatten eller toppen på ett tak, en bro eller en kaj
  surface(x, z, below = Infinity) {
    const t = height(x, z);
    const s = this.solids ? this.solids.top(x, z, below) : -Infinity;
    if (s > t && s > WATER_LEVEL) return { y: s, water: false, solid: true };
    if (t < WATER_LEVEL) return { y: WATER_LEVEL, water: true, solid: false };
    return { y: t, water: false, solid: false };
  }

  groundContact(dt, input) {
    this.airTime = this.onGround ? 0 : (this.airTime || 0) + dt;
    const below = this.pos.y - GEAR + 2.5;
    const surf = this.surface(this.pos.x, this.pos.z, below);
    const water = surf.water;
    const ground = surf.y;
    this.agl = this.pos.y - GEAR - ground;

    // Skrovpunkter mot terräng och byggnader (nos, vingspetsar, stjärt)
    this.axes();
    const pts = [[0, 0, -4.2, 'nose'], [-5.3, 1, -1, 'wing'], [5.3, 1, -1, 'wing'], [0, 1.6, 4.2, 'tail']];
    for (const [x, y, z, part] of pts) {
      const w = new THREE.Vector3(x, y, z).applyQuaternion(this.quat).add(this.pos);
      const th = height(w.x, w.z);
      const h = Math.max(th, WATER_LEVEL);
      if (w.y < h + 0.15 && !(this.onGround && y >= 0 && Math.abs(x) < 1) && !(surf.solid && this.onGround)) {
        if (th < WATER_LEVEL) return this.crash('water', w);
        // Tog skrovet i marken under en landning får spelaren veta vad som var fel
        const landing = !this.onGround && this.agl < 2.5;
        return this.crash('terrain', w, landing ? hullReason(part, { speed: this.airspeed, sink: -this.vel.y, bank: this.bank, pitch: this.pitchAngle, stalled: this.stalled }) : undefined);
      }
      if (this.solids && this.solids.inside(w.x, w.y, w.z) && !(this.onGround && y >= 0 && Math.abs(x) < 1)) {
        return this.crash('building', w);
      }
    }

    if (this.agl < 0) {
      if (water) return this.crash('water', this.pos.clone());
      if (!this.onGround) {
        const vy = this.vel.y;
        const e = 2.2, S = (x, z) => this.surface(x, z, below).y;
        const slope = Math.hypot(S(this.pos.x + e, this.pos.z) - S(this.pos.x - e, this.pos.z),
          S(this.pos.x, this.pos.z + e) - S(this.pos.x, this.pos.z - e)) / (2 * e);
        // Reglerna för när hjulen får ta mark står i landing.js
        const verdict = judgeTouchdown({ speed: this.airspeed, sink: -vy, bank: this.bank, pitch: this.pitchAngle, slope, stalled: this.stalled });
        if (!verdict.ok) return this.crash(surf.solid ? 'building' : 'terrain', this.pos.clone(), verdict.reason);
        this.onGround = true;
        this.takeoff = false;
        this.events.push({ type: 'touchdown', soft: verdict.grade === 'soft', hard: verdict.grade === 'hard', vy, speed: this.airspeed, airTime: this.airTime, solid: surf.solid });
      }
      this.pos.y = ground + GEAR;
      if (this.vel.y < 0) this.vel.y = 0;
    } else if (this.onGround && this.agl < 1.6 && this.vel.y <= 0) {
      // Hjulen följer marken över krön i stället för att hoppa
      this.pos.y = ground + GEAR;
      this.vel.y = Math.min(this.vel.y, 0);
    } else if (this.onGround && this.agl > 0.25) {
      this.onGround = false;
      this.takeoff = true;
      this.events.push({ type: 'liftoff' });
    }

    if (this.onGround) {
      // Friktion: rullmotstånd, broms och sidogrepp
      this.axes();
      const fwdFlat = _fwd.clone().setY(0).normalize();
      const rightFlat = _right.clone().setY(0).normalize();
      const vf = this.vel.dot(fwdFlat), vs = this.vel.dot(rightFlat);
      // Med flyghjälp bromsar planet lugnt själv när gasen är av
      const decel = (input.brake ? 5 : this.assist && this.throttle < 0.08 ? 2.4 : 0.3) * dt;
      const vf2 = Math.sign(vf) * Math.max(0, Math.abs(vf) - decel);
      const vs2 = vs * Math.max(0, 1 - dt * 6);
      const vy = this.vel.y;
      this.vel.copy(fwdFlat).multiplyScalar(vf2).addScaledVector(rightFlat, vs2);
      this.vel.y = vy;
      // Håll vingarna plana och nosen nära marken
      // Följ markens lutning längs och tvärs färdriktningen
      const px = this.pos.x, pz = this.pos.z;
      const S = (x, z) => this.surface(x, z, this.pos.y).y;
      const hF = S(px + fwdFlat.x * 2.5, pz + fwdFlat.z * 2.5), hB = S(px - fwdFlat.x * 2.5, pz - fwdFlat.z * 2.5);
      const hR = S(px + rightFlat.x * 2, pz + rightFlat.z * 2), hL = S(px - rightFlat.x * 2, pz - rightFlat.z * 2);
      const groundPitch = Math.atan2(hF - hB, 5), groundRoll = Math.atan2(hR - hL, 4);
      _e.setFromQuaternion(this.quat, 'YXZ');
      const lift = Math.abs(vf2) > 24 && this.nose(input, Math.abs(vf2)) > 0.1;
      const target = groundPitch + 0.03 + (lift ? THREE.MathUtils.clamp(_e.x - groundPitch, 0, 0.2) : 0);
      _e.x += (target - _e.x) * Math.min(1, dt * 6);
      _e.z += (groundRoll - _e.z) * Math.min(1, dt * 8);
      this.quat.setFromEuler(_e);
    }
  }

  // why: skälet när en landning misslyckades (se landing.js), annars tomt
  crash(kind, where, why) {
    this.events.push({ type: 'crash', kind, where, why });
    this.crashed = true;
  }
}
