// Syntetiskt ljud: motor, fartvind och stallvarnare. Startar vid första tangenttryck.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.vario = true; this.beepPhase = 0; }

  toggleVario() { this.vario = !this.vario; return this.vario; }

  start() {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = 0.0;
    this.master.connect(ctx.destination);
    this.master.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 2);

    this.buildEngine(ctx);

    // Vind: filtrerat brus
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    this.noise = ctx.createBufferSource(); this.noise.buffer = buf; this.noise.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 600; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    this.noise.connect(this.windFilter).connect(this.windGain).connect(this.master);
    this.noise.start();

    // Stallvarnare
    this.horn = ctx.createOscillator(); this.horn.type = 'triangle'; this.horn.frequency.value = 880;
    this.hornGain = ctx.createGain(); this.hornGain.gain.value = 0;
    this.horn.connect(this.hornGain).connect(this.master);
    this.horn.start();

    // Variometer: mjuka pip som blir tätare och ljusare ju mer luften lyfter
    this.vOsc = ctx.createOscillator(); this.vOsc.type = 'sine'; this.vOsc.frequency.value = 600;
    this.vGain = ctx.createGain(); this.vGain.gain.value = 0;
    this.vOsc.connect(this.vGain).connect(this.master);
    this.vOsc.start();
  }

  // Fyrcylindrig boxermotor med tvåbladig propeller, byggd av:
  //  - tändpulser: ett smalt pulståg med många övertoner i tändfrekvensen
  //  - ojämn gång: amplituden gungar i kamaxelns takt, cylindrarna låter lite olika
  //  - avgaser: brus i ett band som slås på och av i takt med tändningarna
  //  - kropp: en låg sinus på halva tändfrekvensen
  //  - propeller: filtrerat brus som pulserar med bladen och växer med farten
  // Allt går genom en mjuk distorsion och ett lågpass som öppnar med varvet.
  buildEngine(ctx) {
    const now = ctx.currentTime;
    const white = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const wd = white.getChannelData(0);
    for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    const noiseSrc = () => { const n = ctx.createBufferSource(); n.buffer = white; n.loop = true; n.start(now, Math.random() * 2); return n; };
    this.whiteBuf = white;

    // Utgång: mjuk distorsion → lågpass → volym
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 2.2) / Math.tanh(2.2); }
    shaper.curve = curve; shaper.oversample = '2x';
    this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 700; this.engFilter.Q.value = 0.8;
    const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 140; body.Q.value = 1.1; body.gain.value = 5;
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0.08;
    this.engBus = ctx.createGain(); this.engBus.gain.value = 0.9;
    this.engBus.connect(shaper).connect(body).connect(this.engFilter).connect(this.engGain).connect(this.master);

    // Tändpulser
    const duty = 0.16, N = 40, re = new Float32Array(N + 1), im = new Float32Array(N + 1);
    for (let n = 1; n <= N; n++) im[n] = (Math.sin(n * Math.PI * duty) / n) * (n === 2 ? 1.4 : 1);
    this.fire = ctx.createOscillator();
    this.fire.setPeriodicWave(ctx.createPeriodicWave(re, im, { disableNormalization: false }));
    this.fireAm = ctx.createGain(); this.fireAm.gain.value = 0.55;
    this.fire.connect(this.fireAm).connect(this.engBus);

    // Ojämn gång: kamaxeltakt (en fjärdedel av tändningarna) och en långsam svajning
    this.cam = ctx.createOscillator(); this.cam.type = 'sine';
    this.camDepth = ctx.createGain(); this.camDepth.gain.value = 0.22;
    this.cam.connect(this.camDepth).connect(this.fireAm.gain);
    this.wobble = ctx.createOscillator(); this.wobble.type = 'sine'; this.wobble.frequency.value = 0.37;
    const wobDepth = ctx.createGain(); wobDepth.gain.value = 0.08;
    this.wobble.connect(wobDepth).connect(this.fireAm.gain);

    // Avgaser: bandbrus som grindas av tändningarna
    this.exhFilter = ctx.createBiquadFilter(); this.exhFilter.type = 'bandpass'; this.exhFilter.frequency.value = 260; this.exhFilter.Q.value = 0.9;
    this.exhAm = ctx.createGain(); this.exhAm.gain.value = 0.5;
    this.exhGate = ctx.createOscillator(); this.exhGate.type = 'square';
    const gateDepth = ctx.createGain(); gateDepth.gain.value = 0.5;
    this.exhGate.connect(gateDepth).connect(this.exhAm.gain);
    this.exhLevel = ctx.createGain(); this.exhLevel.gain.value = 0.35;
    noiseSrc().connect(this.exhFilter).connect(this.exhAm).connect(this.exhLevel).connect(this.engBus);

    // Kropp: låg sinus på halva tändfrekvensen
    this.thrum = ctx.createOscillator(); this.thrum.type = 'sine';
    this.thrumGain = ctx.createGain(); this.thrumGain.gain.value = 0.3;
    this.thrum.connect(this.thrumGain).connect(this.engBus);

    // Propeller: sus som pulserar med bladen; går förbi distorsionen
    this.propFilter = ctx.createBiquadFilter(); this.propFilter.type = 'lowpass'; this.propFilter.frequency.value = 900; this.propFilter.Q.value = 0.5;
    this.propAm = ctx.createGain(); this.propAm.gain.value = 0.6;
    this.blade = ctx.createOscillator(); this.blade.type = 'sine';
    const bladeDepth = ctx.createGain(); bladeDepth.gain.value = 0.4;
    this.blade.connect(bladeDepth).connect(this.propAm.gain);
    this.propGain = ctx.createGain(); this.propGain.gain.value = 0;
    noiseSrc().connect(this.propFilter).connect(this.propAm).connect(this.propGain).connect(this.master);

    for (const o of [this.fire, this.cam, this.wobble, this.exhGate, this.thrum, this.blade]) o.start(now);
    this.jitter = 0;
    this.lastThrottle = 0;
  }

  // Knaller i avgasröret när gasen dras av i hög fart
  pop(level = 1) {
    const ctx = this.ctx, t = ctx.currentTime + Math.random() * 0.03;
    const src = ctx.createBufferSource(); src.buffer = this.whiteBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 220 + Math.random() * 260; bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * level, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09 + Math.random() * 0.06);
    src.connect(bp).connect(g).connect(this.engFilter);
    src.start(t, Math.random()); src.stop(t + 0.2);
  }

  // Krasande ljud när en trädkrona klipps: knäck, prassel och en dov duns
  crunch() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.whiteBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.45, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    src.connect(bp).connect(g).connect(this.master); src.start(t, Math.random()); src.stop(t + 0.6);
    for (let k = 0; k < 3; k++) {
      const s2 = ctx.createBufferSource(); s2.buffer = this.whiteBuf;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
      const g2 = ctx.createGain(); const tk = t + 0.02 + k * 0.05 + Math.random() * 0.03;
      g2.gain.setValueAtTime(0.0001, tk); g2.gain.exponentialRampToValueAtTime(0.3, tk + 0.003); g2.gain.exponentialRampToValueAtTime(0.0001, tk + 0.06);
      s2.connect(hp).connect(g2).connect(this.master); s2.start(tk, Math.random()); s2.stop(tk + 0.1);
    }
    this.thump(0.6);
  }

  toggle() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.1);
    return this.muted;
  }

  thump(strength = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.35 * strength, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.4);
  }

  update(flight) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const dtE = this.lastE ? Math.min(0.1, t - this.lastE) : 0; this.lastE = t;
    // Varvtal: gasen bestämmer mest, fartvinden vevar propellern lite på köpet
    const v0 = flight.airspeed;
    this.jitter += ((Math.random() - 0.5) * 0.02 - this.jitter * 0.6) * Math.min(1, dtE * 8);
    const rpmReal = (700 + (flight.rpm - 6) * 44 + Math.max(0, v0 - 30) * 6) * (1 + this.jitter);
    const fire = rpmReal / 30; // fyra cylindrar, fyrtakt: två tändningar per varv
    const load = Math.max(0, flight.throttle - Math.min(1, v0 / 60)); // full gas i låg fart: motorn sliter
    this.fire.frequency.setTargetAtTime(fire, t, 0.06);
    this.cam.frequency.setTargetAtTime(fire / 4, t, 0.06);
    this.exhGate.frequency.setTargetAtTime(fire, t, 0.06);
    this.thrum.frequency.setTargetAtTime(fire / 2, t, 0.06);
    this.blade.frequency.setTargetAtTime(fire, t, 0.06);
    this.exhFilter.frequency.setTargetAtTime(180 + fire * 3.2, t, 0.1);
    this.engFilter.frequency.setTargetAtTime(380 + flight.throttle * 1500 + load * 600, t, 0.12);
    // Tomgång är ojämnare, högt varv jämnare
    this.camDepth.gain.setTargetAtTime(0.32 - flight.throttle * 0.18, t, 0.2);
    this.exhLevel.gain.setTargetAtTime(0.25 + flight.throttle * 0.35 + load * 0.2, t, 0.1);
    this.engGain.gain.setTargetAtTime(0.05 + flight.throttle * 0.075, t, 0.1);
    this.propGain.gain.setTargetAtTime(Math.min(0.12, 0.012 + (rpmReal / 2700) * 0.03 + (v0 / 80) ** 2 * 0.05), t, 0.15);
    this.propFilter.frequency.setTargetAtTime(500 + rpmReal * 0.35, t, 0.15);
    // Knaller när gasen dras av snabbt i hög fart
    const drop = this.lastThrottle - flight.throttle;
    this.lastThrottle = flight.throttle;
    this.popHeat = Math.max(0, (this.popHeat || 0) + (drop > 0 ? drop * 8 : 0) - dtE * 0.5);
    if (flight.throttle < 0.35 && v0 > 45 && this.popHeat > 0.05 && Math.random() < dtE * 9 * this.popHeat) { this.pop(0.6 + Math.random() * 0.6); this.popHeat *= 0.85; }
    // Enstaka feltändning på tomgång
    if (flight.throttle < 0.15 && Math.random() < dtE * 0.25) {
      this.fireAm.gain.setValueAtTime(0.2, t); this.fireAm.gain.setTargetAtTime(0.55, t + 0.03, 0.05);
    }
    const v = flight.airspeed;
    const turb = flight.air?.turb ?? 0;
    const gust = 1 + Math.min(0.6, turb * 0.08) * Math.sin(t * 3.1) * Math.sin(t * 1.7 + 1);
    this.windGain.gain.setTargetAtTime(Math.min(0.6, ((v / 80) ** 2 * 0.45 + (flight.agl < 10 ? 0.05 : 0) + turb * 0.012) * gust + (this.weatherNoise || 0)), t, 0.12);

    // Variometer på luftens vertikala rörelse
    const lift = (flight.air?.lift ?? 0) + (flight.air?.slope ?? 0);
    const dt = this.lastT ? t - this.lastT : 0; this.lastT = t;
    if (this.vario && !flight.onGround && lift > 0.6) {
      const rate = 1.6 + lift * 0.9;
      this.beepPhase = (this.beepPhase + dt * rate) % 1;
      this.vOsc.frequency.setTargetAtTime(520 + lift * 90, t, 0.05);
      this.vGain.gain.setTargetAtTime(this.beepPhase < 0.45 ? 0.045 : 0, t, 0.012);
    } else if (this.vario && !flight.onGround && lift < -2.5) {
      this.vOsc.frequency.setTargetAtTime(240 + lift * 12, t, 0.1);
      this.vGain.gain.setTargetAtTime(0.018, t, 0.08);
    } else {
      this.vGain.gain.setTargetAtTime(0, t, 0.05);
    }
    this.windFilter.frequency.setTargetAtTime(300 + v * 14, t, 0.2);
    const warn = flight.alpha > 0.22 && !flight.onGround ? 0.05 * (Math.sin(t * 22) > 0 ? 1 : 0.3) : 0;
    this.hornGain.gain.setTargetAtTime(warn, t, 0.02);
  }
}
