// Mätbygge för telefonen (VITE_MATNING=1). Var femte sekund sparas en rad i
// localStorage (vida.matning), som hämtas med scripts/hamta-matning.sh.
const KEY = 'vida.matning';
export function installMeter(parts) {
  const { flight, renderer, touch, dpr, state, painter } = parts;
  if (import.meta.env.VITE_MATNING === 'matris') return void import('./matris.js').then((m) => m.matrix(parts, KEY));
  let log = [];
  try { log = JSON.parse(localStorage.getItem(KEY)) ?? []; } catch { /* ny logg */ }
  const run = Date.now(), times = [], errors = [], jumps = [];
  addEventListener('error', (e) => errors.push(String(e.message)));
  addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));
  let last = 0, saved = 0, heat = -1;
  renderer.info.autoReset = false;
  let js = 0, sim = 0, n = 0, calls = 0, tris = 0, most = 0;
  if (import.meta.env.VITE_MATNING === 'auto') autopilot(flight, state);
  requestAnimationFrame(function f(now) {
    calls = renderer.info.render.calls; tris = renderer.info.render.triangles; most = Math.max(most, tris);
    renderer.info.reset();
    js += painter.jsMs || 0; sim += painter.simMs || 0; n++;
    requestAnimationFrame(f);
    if (last) times.push(now - last);
    if (last && now - last > 200) jumps.push({ ms: Math.round(now - last), js: Math.round(painter.jsMs || 0), prog: renderer.info.programs.length, text: ['toast', 'place-name'].map((i) => document.getElementById(i).textContent).join(' | '), flygning: window.VIDA.tours.run?.def.id });
    last = now;
    if (now - saved < 5000) return;
    saved = now;
    window.__TAURI_INTERNALS__?.invoke('thermal').then((v) => { heat = v; }, () => {});
    if (times.length < 5) return;
    const s = times.splice(0).sort((a, b) => a - b), sum = s.reduce((a, b) => a + b, 0);
    log.push({ run, s: Math.round((Date.now() - run) / 1000), fps: +(1000 * s.length / sum).toFixed(1), p95: s[Math.floor(s.length * 0.95)], varst: s.at(-1), dpr: +dpr().toFixed(2),
      js: +(js / n).toFixed(1), sim: +(sim / n).toFixed(1), rit: calls, tri: Math.round(most / 1000), varme: heat, lutning: !!touch?.tilting, svar: touch?.permission, ...state(),
      v: Math.round(flight.airspeed), agl: Math.round(flight.agl), mark: flight.onGround, skarm: `${innerWidth}x${innerHeight}`, fel: errors.splice(0), hack: jumps.splice(0, 10) });
    most = js = sim = n = 0;
    if (log.length > 400) log = log.slice(-400);
    try { localStorage.setItem(KEY, JSON.stringify(log)); } catch { /* fullt */ }
  });
}

// Mätflygning utan spelare: start hemma, sedan längs floden
function autopilot(flight, state) {
  let last = 0, t = 0;
  requestAnimationFrame(function f(now) {
    requestAnimationFrame(f);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!state().started) return;
    t += dt;
    const V = window.VIDA, rx = V.riverX;
    if (t < 6) return;
    if (!V.cruise) { V.cruise = { dx: 0, dz: -1, speed: 0 }; flight.onGround = false; }
    const p = flight.pos, z = p.z - 50 * dt;
    p.z = z; p.x += (rx(z) - p.x) * Math.min(1, dt * 1.5); p.y = 45;
    flight.vel.set(0, 0, -50); flight.airspeed = 50; flight.agl = 40;
  });
}

