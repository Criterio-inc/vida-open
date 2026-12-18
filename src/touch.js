// Pekskärmen: lutningsstyrning, gasreglage för högertummen, bromsknapp och en knapprad.
// Utan gyro (eller om spelaren nekar) blir vänstra halvan av skärmen en spak man drar i.
import { upOnScreen, tiltAngles, pickSign, tiltToStick } from './tilt.js';

const ICON = {
  pause: '<rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor"/>',
  map: '<path d="M3.5 6.5 9 4l6 2.5 5.5-2.5v13.5L15 20l-6-2.5L3.5 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
  view: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  camera: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.5-2h5L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="12.8" r="3.4"/>',
  back: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4.5v4h4"/>',
  level: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h5M15.5 12h5M12 3.5v3"/>',
  gauge: '<path d="M4.5 16a8 8 0 1 1 15 0"/><path d="m12 13 3.5-4"/>',
};
const svg = (n) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON[n]}</svg>`;

// Skärmens vridning. iOS har window.orientation med känd riktning, andra har screen.orientation.
// Pekaren hålls kvar på reglaget även när tummen glider utanför det
const capture = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch {} };
const screenAngle = () => (typeof window.orientation === 'number' ? window.orientation : screen.orientation?.angle || 0);

export function createTouch({ input, getThrottle, toast }) {
  document.body.classList.add('touch');
  const root = document.createElement('div');
  root.id = 'touch';
  root.hidden = true; // syns först när spelaren tryckt igång
  root.innerHTML = `
    <div class="bar">
      <button data-k="Escape" aria-label="Paus">${svg('pause')}</button>
      <button data-k="KeyK" aria-label="Karta">${svg('map')}</button>
      <button data-k="KeyC" aria-label="Kamera">${svg('view')}</button>
      <button data-k="KeyF" aria-label="Fotoläge">${svg('camera')}</button>
      <button data-k="KeyR" aria-label="Backa">${svg('back')}</button>
      <button data-k="Tab" aria-label="Instrument">${svg('gauge')}</button>
      <button data-a="level" aria-label="Nolla lutningen">${svg('level')}</button>
    </div>
    <div class="stickzone"></div>
    <div class="throttle"><div class="fill"></div><div class="knob"></div><small>gas</small></div>
    <button class="brake">broms</button>
    <button class="snap">Spara bild</button>`;
  document.body.appendChild(root);
  const turn = document.createElement('div');
  turn.id = 'turn';
  turn.innerHTML = '<div>Vänd telefonen på bredden</div>';
  document.body.appendChild(turn);

  // Knappraden
  root.querySelectorAll('.bar button').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (b.dataset.a === 'level') { level(); toast('Lutningen nollad', 1400); return; }
    input.tap(b.dataset.k);
  }));
  root.querySelector('.snap').addEventListener('pointerdown', (e) => { e.preventDefault(); input.tap('Enter'); });

  // Bromsen gäller så länge tummen ligger kvar
  const brake = root.querySelector('.brake');
  brake.addEventListener('pointerdown', (e) => { e.preventDefault(); input.touchBrake = true; brake.classList.add('on'); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) brake.addEventListener(ev, () => { input.touchBrake = false; brake.classList.remove('on'); });

  // Gasreglaget: tummen drar uppåt för mer gas, läget står kvar när man släpper
  const thr = root.querySelector('.throttle');
  const showThrottle = (v) => {
    thr.querySelector('.fill').style.height = `${v * 100}%`;
    thr.querySelector('.knob').style.bottom = `calc(${v * 100}% - 18px)`;
  };
  const setThrottle = (e) => {
    const r = thr.getBoundingClientRect();
    const v = Math.min(1, Math.max(0, (r.bottom - e.clientY) / r.height));
    input.throttleSet = v;
    showThrottle(v);
  };
  thr.addEventListener('pointerdown', (e) => { e.preventDefault(); capture(thr, e); setThrottle(e); input.onAny?.(); });
  let sliding = false;
  thr.addEventListener('pointerdown', () => (sliding = true));
  thr.addEventListener('pointermove', (e) => { if (sliding) setThrottle(e); });
  for (const ev of ['pointerup', 'pointercancel']) thr.addEventListener(ev, () => (sliding = false));

  // Lutningen
  let last = null, sign = 1, neutral = 35, gyro = false;
  function level() {
    if (!last) return;
    const a = screenAngle();
    sign = pickSign(last.beta, last.gamma, a);
    neutral = tiltAngles(upOnScreen(last.beta, last.gamma, sign * a)).lean;
  }
  function onTilt(e) {
    if (e.beta == null) return;
    const first = !last;
    last = { beta: e.beta, gamma: e.gamma };
    if (first) { gyro = true; level(); root.classList.add('gyro'); }
    const t = tiltAngles(upOnScreen(e.beta, e.gamma, sign * screenAngle()));
    input.stick = tiltToStick(t, neutral);
  }
  // Efter en vändning hålls telefonen på ett nytt sätt
  addEventListener('orientationchange', () => setTimeout(level, 600));

  // Utan gyro: dra med vänster tumme, 70 px från startpunkten ger fullt utslag
  const zone = root.querySelector('.stickzone');
  let from = null;
  zone.addEventListener('pointerdown', (e) => {
    if (gyro) return;
    capture(zone, e);
    from = { x: e.clientX, y: e.clientY };
    input.stick = { roll: 0, pitch: 0 };
  });
  zone.addEventListener('pointermove', (e) => {
    if (!from || gyro) return;
    const c = (v) => Math.max(-1, Math.min(1, v / 70));
    input.stick = { roll: c(e.clientX - from.x), pitch: c(e.clientY - from.y) * -1 };
  });
  for (const ev of ['pointerup', 'pointercancel']) zone.addEventListener(ev, () => { from = null; if (!gyro) input.stick = null; });

  return {
    // Startknappen. iOS frågar om rörelsesensorerna först när spelaren trycker,
    // och ljudet får också bara starta efter ett tryck.
    gate(el) {
      return new Promise((resolve) => {
        el.textContent = 'Tryck för att flyga';
        el.classList.add('gate');
        // click och inte pointerdown: Safari räknar bara ett avslutat tryck som spelarens eget val
        const go = async (e) => {
          e.preventDefault();
          el.removeEventListener('click', go);
          input.onAny?.();
          let allowed = true;
          const ask = window.DeviceOrientationEvent?.requestPermission;
          if (ask) allowed = (await ask.call(DeviceOrientationEvent).catch(() => 'denied')) === 'granted';
          if (allowed) addEventListener('deviceorientation', onTilt);
          root.hidden = false;
          showThrottle(getThrottle());
          setTimeout(() => toast(gyro ? 'Luta telefonen för att styra' : 'Dra med vänster tumme för att styra', 3200), 3000);
          document.documentElement.requestFullscreen?.().catch(() => {});
          resolve();
        };
        el.addEventListener('click', go);
      });
    },
    update() {
      if (input.throttleSet == null) showThrottle(getThrottle());
    },
  };
}
