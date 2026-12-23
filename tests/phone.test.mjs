import test from 'node:test';
import assert from 'node:assert/strict';
import { Flight } from '../src/plane/flight.js';
import { WindField } from '../src/world/wind.js';
import { homeStart } from '../src/world/home.js';
import { height } from '../src/world/heightfield.js';
import { thumbToStick } from '../src/tilt.js';
import { Quality } from '../src/quality.js';

const G = 180 / Math.PI;
function plan(o) { const f = new Flight(); f.assist = true; f.windField = new WindField(); f.reset(o); return f; }
const fri = (o = {}) => plan({ x: 3000, z: -3000, y: 700, heading: 0, speed: 45, ...o });
function kor(f, s, inp) { for (let i = 0; i < s * 120 && !f.crashed; i++) { f.windField.t += 1 / 120; f.step(1 / 120, { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, ...(typeof inp === 'function' ? inp(f) : inp) }); } }

test('släppt spak: planet flyger rakt och håller höjden', () => {
  const f = fri(); kor(f, 30, {});
  assert.ok(Math.abs(f.bank) * G < 6, `lutning ${f.bank * G}`);
  assert.ok(Math.abs(f.pos.y - 700) < 45, `höjd ${f.pos.y}`);
});
test('full spak åt sidan svänger stadigt, och planet rätar upp sig när man släpper', () => {
  const f = fri(); let mest = 0;
  kor(f, 8, (g) => { mest = Math.max(mest, Math.abs(g.bank)); return { roll: 1 }; });
  assert.ok(mest * G < 66 && f.bank * G > 35, `lutning ${f.bank * G}, mest ${mest * G}`);
  assert.ok(f.pos.y > 620, `höjd ${f.pos.y}`);
  kor(f, 2.5, {});
  assert.ok(Math.abs(f.bank) * G < 8, `efter ${f.bank * G}`);
});
test('spaken uppåt i botten går inte att överstegra planet med', () => {
  const f = fri(); let still = 0; kor(f, 40, (g) => { still = Math.max(still, g.stalled); return { pitch: 1, roll: 0.6 }; });
  assert.ok(still < 0.3 && !f.crashed, `överstegring ${still}`);
});
test('spaken upp stiger, spaken ner dyker', () => {
  const a = fri(), b = fri(); kor(a, 5, { pitch: 1 }); kor(b, 5, { pitch: -1 });
  assert.ok(a.pos.y > 740, `upp ${a.pos.y}`); assert.ok(b.pos.y < 660, `ner ${b.pos.y}`);
});
test('med bara gas lyfter planet från hemmabasen och är kvar i luften', () => {
  const f = plan(homeStart()); kor(f, 16, { throttleSet: 1 });
  assert.ok(!f.crashed && !f.onGround && f.agl > 12, `agl ${f.agl}, kraschat ${f.crashed}`);
});
test('utan gas glider planet ner och sätter sig mjukt', () => {
  const s = homeStart(), f = plan({ ...s, y: s.y + 14, parked: false, speed: 38 });
  kor(f, 14, { throttleSet: 0 });
  const e = f.events.find((k) => k.type === 'touchdown');
  assert.ok(e && !f.crashed, `agl ${f.agl}, kraschat ${f.crashed}`);
  assert.ok(-e.vy < 4, `sjunk ${-e.vy}`);
});
test('spaken är lugn i mitten, full vid kanten och stannar innanför ringen', () => {
  assert.equal(thumbToStick(4, 0, 62).roll, 0);
  assert.ok(thumbToStick(31, 0, 62).roll < 0.4);
  const s = thumbToStick(0, -200, 62);
  assert.ok(Math.abs(s.pitch - 1) < 1e-9 && s.y === -62);
});
test('upplösningen sänks när det hjälper och går tillbaka när det inte gör det', () => {
  const a = new Quality({ min: 1.3, max: 2, start: 1.8 });
  for (let i = 0; i < 20; i++) a.step(50);
  assert.ok(a.dpr > 1.5, `${a.dpr}`);
  const b = new Quality({ min: 1.3, max: 2, start: 1.8 });
  for (let i = 0; i < 6; i++) b.step(b.dpr > 1.4 ? 24 * b.dpr / 1.8 : 16.7);
  assert.ok(b.dpr < 1.6 && b.dpr >= 1.3, `${b.dpr}`);
});
