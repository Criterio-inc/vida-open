// Upplösningen på telefonen anpassas efter bildtiden. Hjälper det inte att sänka den
// ligger felet någon annanstans, och då går den tillbaka så att bilden förblir skarp.
export class Quality {
  constructor({ min, max, start = max }) {
    this.min = min; this.max = max; this.dpr = start;
    this.trial = null; // { from, ms } medan en sänkning prövas
    this.hold = 3; this.good = 0; // de första sekunderna hackar av andra skäl
  }

  // ms: medeltid per bild den senaste perioden. Svarar med upplösningen att använda.
  step(ms) {
    if (this.trial) {
      const { from, ms: before } = this.trial;
      this.trial = null;
      if (ms > before * 0.93 && ms > 19) { this.dpr = from; this.hold = 12; return this.dpr; }
      this.max = Math.max(this.min, from * 0.95); // hit upp orkar telefonen inte, pendla inte dit igen
    }
    if (this.hold > 0) { this.hold--; return this.dpr; }
    if (ms > 19 && this.dpr > this.min) {
      this.trial = { from: this.dpr, ms };
      this.good = 0;
      this.dpr = Math.max(this.min, this.dpr * 0.86);
    } else if (ms < 17.3 && this.dpr < this.max) {
      if (++this.good >= 6) { this.good = 0; this.dpr = Math.min(this.max, this.dpr * 1.1); }
    } else this.good = 0;
    return this.dpr;
  }
}
