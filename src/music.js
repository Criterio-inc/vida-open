// Musik som skapas medan du flyger. Långsamma ackord i en tonart per miljö,
// glesa klockor som blir fler när flygningen flyter, och en mjuk puls när du
// flyger lågt och fort. Ibland tystnar allt en stund, som andning.
const SCALES = {
  desert: { root: 50, steps: [0, 2, 3, 5, 7, 9, 10] },   // D dorisk
  dunes: { root: 52, steps: [0, 1, 4, 5, 7, 8, 10] },    // E frygisk dur
  steppe: { root: 48, steps: [0, 2, 4, 5, 7, 9, 11] },   // C dur
  forest: { root: 55, steps: [0, 2, 4, 6, 7, 9, 11] },   // G lydisk
  mountain: { root: 45, steps: [0, 2, 3, 5, 7, 8, 10] }, // A moll
  ocean: { root: 51, steps: [0, 2, 4, 6, 7, 9, 11] },    // Ess lydisk
};
const NEXT = { 0: [3, 5, 4, 1], 1: [4, 0, 3], 2: [5, 3], 3: [0, 4, 1, 5], 4: [0, 5, 3], 5: [3, 1, 4, 0] };
const PENTA = [0, 1, 2, 4, 5];

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Music {
  constructor() {
    this.on = true;
    this.ctx = null;
    this.mood = 'desert';
    this.degree = 0;
    this.nextChord = 0;
    this.nextBell = 0;
    this.nextTick = 0;
    this.step = 0;
    this.flow = 0;
    this.night = 0;
    this.phaseEnd = 0;
    this.resting = false;
    this.voices = [];
    this.chord = [];
  }

  start(ctx, dest) {
    if (this.ctx) return;
    this.ctx = ctx;
    const t = ctx.currentTime;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.gain.linearRampToValueAtTime(this.on ? 0.34 : 0, t + 4);
    this.out.connect(dest);

    // Rumsklang: genererat impulssvar
    this.reverb = ctx.createConvolver();
    const len = ctx.sampleRate * 4.2;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    this.reverb.buffer = ir;
    this.wet = ctx.createGain(); this.wet.gain.value = 0.75;
    this.reverb.connect(this.wet).connect(this.out);
    this.dry = ctx.createGain(); this.dry.gain.value = 0.55;
    this.dry.connect(this.out);
    this.dry.connect(this.reverb);

    // Eko för klockorna
    this.delay = ctx.createDelay(2);
    this.delay.delayTime.value = 0.46;
    const fb = ctx.createGain(); fb.gain.value = 0.38;
    const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2400;
    this.delay.connect(dlp).connect(fb).connect(this.delay);
    dlp.connect(this.reverb);
    this.bellBus = ctx.createGain(); this.bellBus.gain.value = 1;
    this.bellBus.connect(this.dry);
    this.bellBus.connect(this.delay);

    // Mattan
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass'; this.padFilter.frequency.value = 900; this.padFilter.Q.value = 0.7;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 380;
    lfo.connect(lfoAmt).connect(this.padFilter.frequency);
    lfo.start();
    this.padBus = ctx.createGain(); this.padBus.gain.value = 0.9;
    this.padFilter.connect(this.padBus).connect(this.dry);

    this.nextChord = t + 1.5;
    this.nextBell = t + 6;
    this.phaseEnd = t + 150 + Math.random() * 90;
  }

  toggle() {
    this.on = !this.on;
    if (this.ctx) this.out.gain.setTargetAtTime(this.on ? 0.34 : 0, this.ctx.currentTime, 0.8);
    return this.on;
  }

  scale() { return SCALES[this.mood] || SCALES.desert; }
  note(degree, octave = 0) {
    const s = this.scale();
    const d = ((degree % 7) + 7) % 7;
    return s.root + s.steps[d] + 12 * (octave + Math.floor(degree / 7)) - (this.night > 0.5 ? 12 : 0);
  }

  playChord(t) {
    // Släpp förra ackordet långsamt
    for (const v of this.voices) {
      v.g.gain.cancelScheduledValues(t);
      v.g.gain.setTargetAtTime(0, t, 1.8);
      v.o.stop(t + 9);
    }
    this.voices = [];
    if (this.resting) return;
    const d = this.degree;
    const notes = [this.note(d, -1), this.note(d + 2), this.note(d + 4), this.note(d + 6)];
    if (Math.random() < 0.5) notes.push(this.note(d + 8)); // nia
    this.chord = notes;
    const ctx = this.ctx;
    notes.forEach((m, i) => {
      for (const [type, det, lvl] of [['triangle', 0, 0.05], ['sawtooth', 7 + i * 2, 0.012]]) {
        const o = ctx.createOscillator(); o.type = type;
        o.frequency.value = mtof(m); o.detune.value = det * (Math.random() < 0.5 ? -1 : 1);
        const g = ctx.createGain(); g.gain.value = 0;
        g.gain.setTargetAtTime(lvl * (i === 0 ? 1.3 : 1), t, 2.2);
        const pan = ctx.createStereoPanner(); pan.pan.value = (i / (notes.length - 1)) * 1.2 - 0.6;
        o.connect(g).connect(pan).connect(this.padFilter);
        o.start(t);
        this.voices.push({ o, g });
      }
    });
  }

  bell(t, midi, level) {
    const ctx = this.ctx;
    const f = mtof(midi);
    const g = ctx.createGain(); g.gain.value = 0;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 3.2);
    const pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8;
    g.connect(pan).connect(this.bellBus);
    const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2.76;
    const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.35, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    o1.connect(g); o2.connect(g2).connect(g);
    o1.start(t); o2.start(t); o1.stop(t + 3.4); o2.stop(t + 1);
  }

  tick(t, level, accent) {
    const ctx = this.ctx;
    // Mjuk hi-hat av filtrerat brus
    const len = 0.05 * ctx.sampleRate;
    if (!this.noiseBuf) {
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6500;
    const g = ctx.createGain(); g.gain.value = level * (accent ? 1 : 0.6);
    src.connect(hp).connect(g).connect(this.dry);
    src.start(t);
    if (accent) {
      // Mjuk bastrumma och en kort knäppning från ackordet
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
      const kg = ctx.createGain(); kg.gain.setValueAtTime(level * 5, t); kg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      o.connect(kg).connect(this.out); o.start(t); o.stop(t + 0.4);
    }
    if (this.chord.length) {
      const m = this.chord[1 + (this.step % (this.chord.length - 1))] + 12;
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(m);
      const pg = ctx.createGain(); pg.gain.setValueAtTime(level * 1.6, t); pg.gain.exponentialRampToValueAtTime(0.0005, t + 0.4);
      o.connect(pg).connect(this.bellBus); o.start(t); o.stop(t + 0.45);
    }
  }

  // Klockspel när något hittas: en stigande arpeggio i tonarten
  chime(kind = 'pass', step = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.02;
    // Ringar: en ton per ring, uppåt i skalan
    if (kind === 'ring') { this.bell(t, this.note(this.degree + step, 1), 0.05); return; }
    if (kind === 'trick') { this.bell(t, this.note(this.degree + 4, 2), 0.035); this.bell(t + 0.09, this.note(this.degree + 7, 2), 0.03); return; }
    const degs = kind === 'found' ? [0, 2, 4, 7, 9] : [4, 7];
    degs.forEach((d, i) => this.bell(t + i * 0.11, this.note(this.degree + d, 1), kind === 'found' ? 0.06 : 0.045));
  }

  // mood: miljö; flow 0..1: hur mycket flygningen flyter; night 0..1
  update(mood, flowTarget, night) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.flow += (flowTarget - this.flow) * 0.02;
    this.night = night;
    this.wet.gain.setTargetAtTime(0.75 + night * 0.25, t, 2);
    this.padFilter.frequency.setTargetAtTime(700 + (1 - night) * 500 + this.flow * 600, t, 1.5);

    // Andningspauser
    if (t > this.phaseEnd) {
      this.resting = !this.resting;
      this.phaseEnd = t + (this.resting ? 25 + Math.random() * 30 : 160 + Math.random() * 120);
      if (this.resting) this.nextChord = t;
    }

    if (t >= this.nextChord) {
      if (mood !== this.mood) { this.mood = mood; this.degree = 0; }
      else { const opts = NEXT[this.degree] || [0]; this.degree = opts[Math.floor(Math.random() * opts.length)]; }
      this.playChord(t + 0.05);
      this.nextChord = t + (this.night > 0.5 ? 14 : 10) + Math.random() * 5;
    }

    if (t >= this.nextBell) {
      const level = (this.resting ? 0.02 : 0.035) + this.flow * 0.02;
      const deg = PENTA[Math.floor(Math.random() * PENTA.length)] + this.degree;
      this.bell(t + 0.02, this.note(deg, 1 + (Math.random() < 0.35 ? 1 : 0)), level);
      if (Math.random() < 0.3 + this.flow * 0.3) this.bell(t + 0.32, this.note(deg + 2, 1), level * 0.7);
      const rate = (this.resting ? 0.08 : 0.22) + this.flow * 0.8 - this.night * 0.08;
      this.nextBell = t + (-Math.log(Math.random()) / Math.max(0.05, rate));
    }

    // Puls när flygningen flyter: åttondelar i 92 slag per minut
    if (this.flow > 0.15 && !this.resting) {
      const eighth = 60 / 92 / 2;
      if (this.nextTick < t) this.nextTick = t + 0.05;
      while (this.nextTick < t + 0.2) {
        this.tick(this.nextTick, 0.03 * Math.min(1, (this.flow - 0.15) * 2), this.step % 4 === 0);
        this.step++;
        this.nextTick += eighth;
      }
    }
  }
}
