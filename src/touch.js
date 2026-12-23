// Pekskärmen: en spak för vänstertummen, gasreglage för högertummen, bromsknapp och en knapprad.
// Den som vill kan i stället styra genom att luta telefonen.
import { upOnScreen, tiltAngles, pickSign, tiltToStick, thumbToStick } from './tilt.js';

const REACH = 62; // pixlar från mitten till fullt utslag
const KEY = 'vida.lutning';

const ICON = {
  pause: '<rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor"/>',
  map: '<path d="M3.5 6.5 9 4l6 2.5 5.5-2.5v13.5L15 20l-6-2.5L3.5 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
  view: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  camera: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.5-2h5L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="12.8" r="3.4"/>',
  back: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4.5v4h4"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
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
      <button data-k="Settings" aria-label="Inställningar">${svg('settings')}</button>
    </div>
    <div class="stickzone"></div><div class="stick"><i></i></div>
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
    input.tap(b.dataset.k);
  }));
  // click: iOS öppnar bara delningsrutan efter ett avslutat tryck
  root.querySelector('.snap').addEventListener('click', (e) => { e.preventDefault(); input.tap('Enter'); });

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

  // Lutningen, för den som hellre styr så
  let last = null, sign = 1, neutral = 35, permission = null;
  let tilt = false;
  const store = (v) => { try { if (v === undefined) return localStorage.getItem(KEY) === '1'; localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* minns inte valet */ } return false; };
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
    if (first) level();
    input.stick = tiltToStick(tiltAngles(upOnScreen(e.beta, e.gamma, sign * screenAngle())), neutral);
  }
  async function setTilt(on) {
    removeEventListener('deviceorientation', onTilt);
    last = null; input.stick = null;
    if (on) {
      permission = 'behövs inte';
      const ask = window.DeviceOrientationEvent?.requestPermission;
      if (ask) permission = await ask.call(DeviceOrientationEvent).catch((err) => `fel: ${err}`);
      on = permission === 'granted' || !ask;
      if (on) addEventListener('deviceorientation', onTilt);
    }
    tilt = on;
    root.classList.toggle('gyro', tilt);
    store(tilt);
    return tilt;
  }
  // Efter en vändning hålls telefonen på ett nytt sätt
  addEventListener('orientationchange', () => setTimeout(level, 600));

  // Spaken: den hamnar under tummen var man än sätter ner den
  const zone = root.querySelector('.stickzone'), stick = root.querySelector('.stick'), knob = stick.querySelector('i');
  let from = null, id = null;
  const move = (x, y) => {
    const s = thumbToStick(x - from.x, y - from.y, REACH);
    input.stick = { roll: s.roll, pitch: s.pitch };
    knob.style.transform = `translate(${s.x}px, ${s.y}px)`;
  };
  zone.addEventListener('pointerdown', (e) => {
    if (tilt || from) return;
    e.preventDefault();
    capture(zone, e);
    id = e.pointerId; from = { x: e.clientX, y: e.clientY };
    stick.style.left = `${from.x}px`; stick.style.top = `${from.y}px`;
    stick.classList.add('on');
    move(from.x, from.y);
  });
  zone.addEventListener('pointermove', (e) => { if (from && e.pointerId === id) move(e.clientX, e.clientY); });
  for (const ev of ['pointerup', 'pointercancel']) zone.addEventListener(ev, (e) => {
    if (e.pointerId !== id) return;
    from = null; id = null; input.stick = null;
    stick.classList.remove('on'); stick.style.left = stick.style.top = ''; knob.style.transform = '';
  });

  return {
    get tilting() { return tilt; },
    get permission() { return permission; },
    async setTilt(want) { if (!(await setTilt(want)) && want) toast('Rörelsesensorn är avstängd', 2600); },
    // Visas när planet har lättat, då behövs det
    steerTip() { toast(tilt ? 'Luta telefonen för att styra' : 'Styr med vänster tumme', 3600); },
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
          if (store()) await setTilt(true);
          root.hidden = false;
          showThrottle(getThrottle());
          // Appen fyller redan skärmen. Där skulle iOS visa en text med den interna adressen, tauri://localhost.
          if (!window.__TAURI_INTERNALS__) document.documentElement.requestFullscreen?.().catch(() => {});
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
