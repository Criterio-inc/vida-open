import test from 'node:test';
import assert from 'node:assert/strict';
const ctx = new Proxy({}, { get: (t, k) => (k === 'canvas' ? { width: 1, height: 1 } : t[k] ?? (() => ({ addColorStop() {} }))), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
const { HOME, toHome, fromHome, homeStart, homeClear, atHome } = await import('../src/world/home.js');
const { height, WATER_LEVEL } = await import('../src/world/heightfield.js');
const { buildVegData, VEG_TYPES } = await import('../src/world/chunkgen.js');
const { Flight } = await import('../src/plane/flight.js');
const { Solids } = await import('../src/world/solids.js');
const { homeColliders } = await import('../src/base/base.js');
const { startAdvice, countsAsHome } = await import('../src/base/guide.js');

const styr = (o = {}) => ({ pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, brake: false, ...o });
function plan(start = homeStart()) {
  const f = new Flight();
  f.solids = new Solids();
  f.solids.add('home', homeColliders(), HOME.x, HOME.z, 200);
  f.reset(start);
  return f;
}
const kor = (f, s, input) => { for (let i = 0; i < s * 120 && !f.crashed; i++) f.step(1 / 120, typeof input === 'function' ? input(f) : input); };

test('basens mått går fram och tillbaka', () => {
  const p = fromHome(-40, 120), q = toHome(p.x, p.z);
  assert.ok(Math.abs(q.u + 40) < 1e-9 && Math.abs(q.v - 120) < 1e-9);
});
test('banan och gårdsplanen är helt plana och ligger över vattnet', () => {
  for (let v = -HOME.half; v <= HOME.half; v += 5) for (let u = -HOME.width; u <= HOME.width; u += 2) { const p = fromHome(u, v); assert.ok(Math.abs(height(p.x, p.z) - HOME.y) < 0.01, `u ${u} v ${v}`); }
  const h = fromHome(HOME.hangar.u, HOME.hangar.v);
  assert.ok(Math.abs(height(h.x, h.z) - HOME.y) < 0.01);
  assert.ok(HOME.y > WATER_LEVEL + 2);
});
test('inget växer på banan eller i hangaren', () => {
  for (const x0 of [-1024, 0]) for (const z0 of [-1024, 0]) {
    const veg = buildVegData(x0, z0, 1024, 7, 0.6);
    for (const t of VEG_TYPES) for (let i = 0; i < veg[t].count; i++) assert.ok(!homeClear(x0 + veg[t].mats[i * 16 + 12], z0 + veg[t].mats[i * 16 + 14]), t);
  }
});
test('planet står still på banan tills man ger gas', () => {
  const f = plan(), p = f.pos.clone();
  kor(f, 20, styr());
  assert.ok(!f.crashed && f.onGround && f.pos.distanceTo(p) < 0.5, `rörde sig ${f.pos.distanceTo(p)}`);
});
test('full gas och nosen upp ger en start med god marginal, och planet kommer ut ur ravinen', () => {
  const f = plan(); let lyft = null, lagst = 99;
  kor(f, 30, (g) => {
    if (lyft === null && !g.onGround && g.agl > 0.5) lyft = toHome(g.pos.x, g.pos.z).v - HOME.start;
    if (lyft !== null && g.airTime > 3) lagst = Math.min(lagst, g.agl);
    const v = g.vel.length();
    return styr({ throttleDelta: 1, pitch: v > 26 && g.pitchAngle < 0.17 ? 0.6 : 0 });
  });
  assert.ok(!f.crashed, 'kraschade');
  assert.ok(lyft > 40 && lyft < 230, `lättade efter ${lyft} m`);
  const rim = fromHome(-120, 0), kant = height(rim.x, rim.z); // ravinens överkant intill basen
  assert.ok(f.pos.y > kant + 5 && lagst > 2, `höjd ${f.pos.y}, kanten ${kant}, lägst ${lagst}`);
});
test('en landning hemma räknas, men inte ett litet hopp eller en landning någon annanstans', () => {
  const p = fromHome(1, -90), f = plan({ ...p, y: HOME.y + 6, heading: HOME.heading, speed: 36 });
  f.throttle = 0.12; f.airTime = 90;
  kor(f, 25, (g) => styr({ brake: g.onGround }));
  const e = f.events.find((k) => k.type === 'touchdown');
  assert.ok(e && !f.crashed && f.vel.length() < 1, 'landade inte');
  assert.ok(countsAsHome(f.pos.x, f.pos.z, e.airTime));
  assert.ok(!countsAsHome(f.pos.x, f.pos.z, 5));
  assert.ok(!countsAsHome(f.pos.x + 900, f.pos.z, 90));
  assert.ok(atHome(f.pos.x, f.pos.z));
});
test('porten är öppen, väggarna och tornet är fasta', () => {
  const f = plan(), S = f.solids, i = fromHome(HOME.hangar.u - 5, HOME.hangar.v);
  assert.ok(!S.inside(i.x, HOME.y + 2, i.z), 'mitt i hangaren ska vara fritt');
  assert.equal(S.top(i.x, i.z, HOME.y + 1), -Infinity);
  assert.ok(S.inside(i.x, HOME.y + 6.5, i.z), 'taket ska vara fast');
  let vagg = 0; for (let v = -125; v < -70; v += 0.1) { const q = fromHome(HOME.hangar.u - 6, v); if (S.inside(q.x, HOME.y + 2, q.z)) vagg++; }
  assert.ok(vagg > 5);
});
test('hjälptexten säger rätt sak i rätt ögonblick', () => {
  const s = { onGround: true, speed: 0, throttle: 0, takeoffs: 0 };
  assert.equal(startAdvice(s), 'throttle');
  assert.equal(startAdvice({ ...s, speed: 12, throttle: 1 }), null);
  assert.equal(startAdvice({ ...s, speed: 27, throttle: 1 }), 'lift');
  for (const speed of [15, 30]) assert.equal(startAdvice({ ...s, speed, throttle: 0.1 }), null); // rullar ut efter landning
  assert.equal(startAdvice({ ...s, onGround: false, speed: 40 }), null);
  assert.equal(startAdvice({ ...s, takeoffs: 3 }), null);
});
