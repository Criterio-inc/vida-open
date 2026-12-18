// Konster i luften som ger poäng: roll, dubbelroll, loop, ytterloop,
// ryggflygning, kniveggen och lågflyg. Räknas ur planets egna vinkelhastigheter.
import * as THREE from 'three';

const TWO_PI = Math.PI * 2;
const _up = new THREE.Vector3(), _right = new THREE.Vector3();

export class Tricks {
  constructor(onTrick) {
    this.onTrick = onTrick; // (namn, poäng)
    this.roll = 0; this.rollIdle = 0; this.lastRoll = -99; this.rollCount = 0;
    this.loop = 0; this.loopIdle = 0;
    this.inverted = 0; this.invertedDone = false;
    this.knife = 0; this.knifeDone = false;
    this.low = 0;
    this.t = 0;
  }

  reset() { this.roll = 0; this.resetLoop(); this.inverted = 0; this.knife = 0; this.low = 0; }
  resetLoop() { this.loop = 0; this.sawVertical = false; this.sawInverted = false; }

  update(dt, f) {
    this.t += dt;
    if (f.onGround || f.crashed) { this.reset(); return; }
    _up.set(0, 1, 0).applyQuaternion(f.quat);
    _right.set(1, 0, 0).applyQuaternion(f.quat);

    // Roll: summera rollhastigheten åt ett håll. Byter man håll eller släpper en stund nollas den.
    const rr = f.rate.z;
    // Rollar i följd utan paus räknas som dubbel- och trippelroll.
    if (Math.abs(rr) > 0.35) {
      if (this.roll && Math.sign(rr) !== Math.sign(this.roll)) { this.roll = 0; this.rollCount = 0; }
      this.roll += rr * dt; this.rollIdle = 0;
    } else if ((this.rollIdle += dt) > 0.8) { this.roll = 0; this.rollCount = 0; }
    if (Math.abs(this.roll) >= TWO_PI * 0.97) {
      this.roll = Math.sign(this.roll) * 1e-6; // behåll riktningen så att nästa roll kan kedjas
      this.rollCount++;
      if (this.rollCount >= 3) this.onTrick('Trippelroll', 400);
      else if (this.rollCount === 2) this.onTrick('Dubbelroll', 250);
      else this.onTrick('Roll', 100);
    }

    // Loop: summera tippningen. Positiv = vanlig loop, negativ = ytterloop.
    // En brant sväng tippar också runt planets axel, så loopen räknas bara om
    // nosen har pekat lodrätt och planet legat upp och ner på vägen.
    const pr = f.rate.x;
    const fwdY = 2 * (f.quat.w * f.quat.x - f.quat.y * f.quat.z); // nosens y-komponent
    if (Math.abs(pr) > 0.25 && f.stalled < 0.5) {
      if (this.loop && Math.sign(pr) !== Math.sign(this.loop)) this.resetLoop();
      this.loop += pr * dt; this.loopIdle = 0;
      if (Math.abs(fwdY) > 0.8) this.sawVertical = true;
      if (_up.y < -0.3) this.sawInverted = true;
    } else if ((this.loopIdle += dt) > 1.2) this.resetLoop();
    if (Math.abs(this.loop) >= TWO_PI * 0.95) {
      const outside = this.loop < 0, real = this.sawVertical && this.sawInverted;
      this.resetLoop();
      if (real) this.onTrick(outside ? 'Ytterloop' : 'Loop', outside ? 600 : 300);
    }

    // Ryggflygning: upp och ner i tre sekunder
    if (_up.y < -0.75) {
      this.inverted += dt;
      if (this.inverted > 3 && !this.invertedDone) { this.invertedDone = true; this.onTrick('Ryggflygning', 150); }
    } else { this.inverted = 0; this.invertedDone = false; }

    // Kniveggen: vingarna lodrätt utan att tappa höjd
    if (Math.abs(_right.y) > 0.9 && Math.abs(f.vel.y) < 6 && f.airspeed > 35) {
      this.knife += dt;
      if (this.knife > 2.5 && !this.knifeDone) { this.knifeDone = true; this.onTrick('Kniveggen', 200); }
    } else { this.knife = 0; this.knifeDone = false; }

    // Lågflyg: under tio meter i god fart, poäng var tredje sekund
    if (f.agl < 10 && f.airspeed > 42) {
      this.low += dt;
      if (this.low > 3) { this.low = 0; this.onTrick('Lågflyg', 60); }
    } else this.low = Math.max(0, this.low - dt * 2);
  }
}
