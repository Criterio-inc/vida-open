// Landningsmätarna: fart och höjd över marken, genomskinligt i bilden på var sin sida om planet.
// De tonas fram när planet sjunker mot marken och försvinner när det stiger igen.
// Fartmätaren har ett band att hålla sig inom, höjdmätaren visar marken och hur fort planet sjunker.
import { approachShown, approachAdvice, maxSink, SPEED_BAND } from './plane/landing.js';

const ADVICE = {
  fast: 'Sakta in',
  slow: 'Mer fart',
  steep: 'För brant',
  bank: 'Plana ut vingarna',
  noseLow: 'Lyft nosen',
  noseHigh: 'Sänk nosen',
};
const V0 = 60, V1 = 240; // fartskalan i km/h, nedifrån och upp
const H1 = 40; // höjdskalan i meter, marken längst ner
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const onScale = (kmh) => (kmh - V0) / (V1 - V0);

export function createApproach() {
  const lo = Math.round(SPEED_BAND.lo * 3.6), hi = Math.round(SPEED_BAND.hi * 3.6);
  const root = document.createElement('div');
  root.id = 'approach';
  root.innerHTML = `
    <div class="tape speed">
      <span class="cap">fart</span>
      <div class="band" style="bottom:${onScale(lo) * 100}%;height:${(onScale(hi) - onScale(lo)) * 100}%"><em class="hi">${hi}</em><em class="lo">${lo}</em></div>
      <div class="mark"><b>0</b><small>km/h</small></div>
    </div>
    <div class="tape alt">
      <span class="cap">höjd</span>
      <div class="mark"><b>0</b><small>m</small><i></i></div>
    </div>
    <div class="advice"></div>`;
  document.body.appendChild(root);
  const q = (s) => root.querySelector(s);
  const el = {
    speed: q('.speed'), speedMark: q('.speed .mark'), speedNum: q('.speed b'),
    altMark: q('.alt .mark'), altNum: q('.alt b'), sink: q('.alt i'), advice: q('.advice'),
  };

  // Skriv bara till sidan när något faktiskt har ändrats
  const last = {};
  const put = (key, value, apply) => { if (last[key] !== value) { last[key] = value; apply(value); } };

  let shown = false, climb = 0, groundT = 0;
  return {
    get shown() { return shown; },
    update(dt, flight, hide = false) {
      climb += (flight.vel.y - climb) * Math.min(1, dt * 3);
      groundT = flight.onGround ? groundT + dt : 0;
      shown = !hide && approachShown(shown, { agl: flight.agl, climb, onGround: flight.onGround, groundTime: groundT });
      put('show', shown, (v) => root.classList.toggle('show', v));
      if (!shown) return;

      const speed = flight.airspeed, kmh = speed * 3.6;
      const agl = Math.max(0, flight.agl);
      const sink = flight.onGround ? 0 : -climb;
      put('vp', Math.round(clamp01(onScale(kmh)) * 500) / 500, (v) => el.speedMark.style.setProperty('--p', v));
      put('v', Math.round(kmh), (v) => (el.speedNum.textContent = v));
      const inBand = speed >= SPEED_BAND.lo && speed <= SPEED_BAND.hi;
      put('band', inBand, (v) => { el.speed.classList.toggle('ok', v); el.speedMark.classList.toggle('warn', !v); });

      put('hp', Math.round(clamp01(agl / H1) * 500) / 500, (v) => el.altMark.style.setProperty('--p', v));
      put('h', Math.round(agl), (v) => (el.altNum.textContent = v));
      put('sink', sink > 0.25 ? `↓ ${sink.toFixed(1).replace('.', ',')} m/s` : '', (v) => (el.sink.textContent = v));
      put('steep', sink > maxSink(speed), (v) => el.altMark.classList.toggle('warn', v));

      const why = flight.onGround ? null : approachAdvice({ speed, sink, bank: flight.bank, pitch: flight.pitchAngle, agl, stalled: flight.stalled });
      put('advice', ADVICE[why] || '', (v) => (el.advice.innerHTML = v ? `<span>${v}</span>` : ''));
    },
  };
}
