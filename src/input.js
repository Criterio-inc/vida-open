// Tangentbord och telefonens lutning. Digitala tangenter mjukas upp till analoga värden.
export class Input {
  constructor() {
    this.down = new Set();
    this.pressed = new Set();
    this.invertPitch = false; // false = pilotstil: ↑ trycker ner nosen
    this.pitch = 0; this.roll = 0; this.yaw = 0;
    // Pekskärmen: lutningen ger en spak, gasreglaget ett fast värde och en egen bromsknapp
    this.stick = null;
    this.throttleSet = null;
    this.touchBrake = false;
    addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
      this.onAny?.();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
  }

  has(...codes) { return codes.some((c) => this.down.has(c)); }
  // En knapp på skärmen räknas som ett tangenttryck
  tap(code) { this.pressed.add(code); this.onAny?.(); }
  took(code) { const p = this.pressed.has(code); this.pressed.delete(code); return p; }
  endFrame() { this.pressed.clear(); }

  update(dt) {
    const ease = (cur, target, up, back) => {
      const rate = Math.abs(target) > Math.abs(cur) && Math.sign(target) === Math.sign(cur || target) ? up : back;
      return cur + (target - cur) * Math.min(1, dt * rate);
    };
    let p = (this.has('ArrowDown') ? 1 : 0) - (this.has('ArrowUp') ? 1 : 0);
    let r = (this.has('ArrowRight') ? 1 : 0) - (this.has('ArrowLeft') ? 1 : 0);
    if (this.stick) {
      if (!p) p = this.stick.pitch;
      if (!r) r = this.stick.roll;
    }
    if (this.invertPitch) p = -p;
    const y = (this.has('KeyX') ? 1 : 0) - (this.has('KeyZ') ? 1 : 0);
    this.pitch = ease(this.pitch, p, 4.5, 7);
    this.roll = ease(this.roll, r, 5, 8);
    this.yaw = ease(this.yaw, y, 4, 6);
    this.throttleDelta = (this.has('ShiftLeft', 'ShiftRight', 'KeyW') ? 1 : 0) - (this.has('ControlLeft', 'ControlRight', 'KeyS') ? 1 : 0);
    this.brake = this.has('Space') || this.touchBrake;
  }
}
