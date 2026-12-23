// En enkel autopilot som flyger de fem flygningarna med samma spak och gas som spelaren har.
const ctx = new Proxy({}, { get: (t, k) => (k === 'canvas' ? { width: 1, height: 1 } : t[k] ?? (() => ({ addColorStop() {} }))), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
const { flights } = await import('../src/flights/list.js');
const { FlightRun } = await import('../src/flights/run.js');
const { Flight } = await import('../src/plane/flight.js');
const { CLIMB_FULL } = await import('../src/plane/assist.js');
const { WindField } = await import('../src/world/wind.js');
const { HOME, fromHome, toHome, homeStart } = await import('../src/world/home.js');
const { height, riverX, WATER_LEVEL } = await import('../src/world/heightfield.js');
const { Solids } = await import('../src/world/solids.js');
const { archColliders } = await import('../src/world/arches.js');

const cl = (v, a = -1, b = 1) => Math.min(b, Math.max(a, v));
function toward(f, x, y, z) {
  const dx = x - f.pos.x, dz = z - f.pos.z, d = Math.hypot(dx, dz);
  let e = Math.atan2(dx, -dz) - Math.atan2(f.vel.x, -f.vel.z); e = Math.atan2(Math.sin(e), Math.cos(e));
  return { d, roll: cl(e * 2.2), pitch: cl(Math.atan2(y - f.pos.y, Math.max(d, 60)) / CLIMB_FULL) };
}
// Motorn av: rakt mot banan, och nosen efter hur högt planet ligger över glidbanan
function glide(f) {
  const h = toHome(f.pos.x, f.pos.z), m = fromHome(0, Math.min(h.v + 420, 200)), want = HOME.y + 2 + Math.max(0, -60 - h.v) * 0.14;
  return { ...toward(f, m.x, 0, m.z), pitch: cl((want - f.pos.y) / 90, -0.6, 0.25), brake: f.pos.y > want + 12 };
}
function steer(f, r, gas) {
  const g = r.goal, p = f.pos;
  if ((f.agl < 22 || f.onGround) && !r.def.engineOff && f.airTime < 12) return { roll: 0, pitch: 0.2, throttleSet: r.next && g.type === 'land' ? 0 : 1 };
  if (g.type === 'land') {
    if (r.def.engineOff) return glide(f);
    // Runt till söder om banan, sedan rakt in längs mittlinjen
    const h = toHome(p.x, p.z), inn = f.inn = f.inn ? Math.abs(h.u) < 150 && h.v < 250 : h.v < -900 && Math.abs(h.u) < 90;
    const m = inn ? fromHome(0, Math.min(h.v + 220, 200)) : fromHome(0, -1500);
    const a = toward(f, m.x, 0, m.z), want = HOME.y + 1.8 + Math.max(0, (inn ? -60 - h.v : 1400)) * 0.11;
    const over = Math.max(height(p.x + f.vel.x * 3, p.z + f.vel.z * 3), height(p.x, p.z)) + 25;
    a.pitch = cl(((inn ? want : Math.max(want, over)) - p.y) / 40);
    if (r.def.engineOff && !inn) a.pitch = 0;
    return { ...a, throttleSet: inn && h.v > -900 ? (f.airspeed < 38 && h.v < -120 ? 0.4 : 0) : inn ? 0.4 : gas, brake: inn && f.airspeed > 44 };
  }
  if (g.type === 'low') { const z = p.z - f.airspeed * 2, a = toward(f, riverX(z), 0, z); return { ...a, pitch: cl((WATER_LEVEL + 7 - p.y) / 25), throttleSet: gas }; }
  if (g.type === 'ring') { const z = p.z - f.airspeed * 2, far = Math.hypot(p.x - g.x, p.z - g.z) > 110, a = far ? toward(f, riverX(z), g.y, z) : toward(f, g.x, g.y, g.z); return { ...a, pitch: cl((g.y - p.y) / 35), throttleSet: gas }; }
  // Stig ur ravinen längs floden innan kursen läggs om
  if (!f.up) { f.up = p.y > 125; const z = p.z - f.airspeed * 2; return { ...toward(f, riverX(z), 0, z), pitch: 0.9, throttleSet: 1 }; }
  // Valv: ställ upp rakt framför öppningen, flyg sedan igenom
  if (g.type === 'arch') {
    if (f.for !== g) { f.for = g; f.line = false; f.dir = Math.sign((p.x - g.x) * g.dir[0] + (p.z - g.z) * g.dir[1]); }
    const v = ((p.x - g.x) * g.dir[0] + (p.z - g.z) * g.dir[1]) * f.dir, at = (k) => [g.x + g.dir[0] * f.dir * k, g.y, g.z + g.dir[1] * f.dir * k];
    if (!f.line) { const [x, , z] = at(950), a = toward(f, x, 0, z); if (a.d < 220) f.line = true; return { ...a, pitch: cl((Math.max(110, height(p.x + f.vel.x * 3, p.z + f.vel.z * 3) + 45) - p.y) / 50), throttleSet: gas }; }
    if (v < -40) f.for = null; // bom: vänd och försök från andra hållet
    const [x, , z] = at(v > 0 ? v - 170 : -300), a = toward(f, x, 0, z), clear = v > 200 ? height(p.x + f.vel.x * 2, p.z + f.vel.z * 2) + 25 : 0;
    return { ...a, pitch: cl((Math.max(clear, g.y + Math.max(0, v - 260) * 0.15) - p.y) / 35), throttleSet: gas };
  }
  const a = toward(f, g.x, g.y, g.z), ahead = height(p.x + f.vel.x * 3, p.z + f.vel.z * 3) + 30;
  if (a.d > 300 && p.y < ahead) a.pitch = 0.7;
  return { ...a, throttleSet: gas };
}

export function fly(id, gas = 1, limit = 240) {
  const def = flights().find((d) => d.id === id), f = new Flight(), r = new FlightRun(def), log = [];
  f.assist = true; f.windField = new WindField(); f.solids = new Solids();
  for (const g of def.goals) if (g.arch) f.solids.add(g.arch.id, archColliders(g.arch), g.arch.x, g.arch.z, g.arch.span);
  f.reset(def.start || homeStart());
  let t = 0;
  for (; !r.done && t < limit && !f.crashed; t += 1 / 120) {
    const a = steer(f, r, gas);
    if (def.engineOff) { f.throttle = 0; a.throttleSet = null; }
    f.windField.t += 1 / 120; f.step(1 / 120, { yaw: 0, throttleDelta: 0, ...a });
    r.update(1 / 120, f, f.events.find((e) => e.type === 'touchdown')); f.events.length = 0;
    log.push(...r.events.map((e) => ({ ...e, t }))); r.events.length = 0;
  }
  return { def, r, log, t, crashed: f.crashed, value: log.find((e) => e.type === 'end')?.value ?? null, at: f.pos.toArray().map(Math.round), home: toHome(f.pos.x, f.pos.z) };
}
if (process.argv[2] === 'flyg') for (const gas of [0.8, 0.6, 0.45]) {
  const o = fly(process.argv[3], gas, 200);
  console.log(o.def.id, 'gas', gas, 't', o.t.toFixed(0), 'värde', o.value?.toFixed(1), o.crashed ? 'KRASCH' : '', o.at.join(','), 'uv', o.home.u | 0, o.home.v | 0, o.log.map((e) => `${e.type}@${e.t.toFixed(0)}`).join(' '));
}
