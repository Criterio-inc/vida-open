import test from 'node:test';
import assert from 'node:assert/strict';
import { fly } from './pilot.mjs';
const { flights, medalFor, isBetter, show, showLimit } = await import('../src/flights/list.js');
const { FlightRun } = await import('../src/flights/run.js');
const { HOME } = await import('../src/world/home.js');
const def = (id) => flights().find((f) => f.id === id);
const plan = (x, y, z, o = {}) => ({ pos: { x, y, z }, agl: 30, onGround: false, crashed: false, ...o });

// Samma spak och gas som spelaren har ska räcka till en medalj i alla fem
for (const [id, gas] of [['floden', 0.6], ['valven', 0.6], ['posten', 0.8], ['ytan', 0.45], ['tyst', 0]]) {
  test(`${def(id).name} går att flyga från start till medalj`, () => {
    const o = fly(id, gas);
    assert.ok(!o.crashed, `kraschade vid ${o.at}`);
    assert.ok(medalFor(o.def, o.value), `värde ${o.value}`);
  });
}
test('medaljgränserna ligger i ordning och räknas åt rätt håll', () => {
  assert.equal(flights().length, 5);
  for (const f of flights()) {
    const [g, s, b] = f.limits; assert.ok(f.better === 'low' ? g < s && s < b : g > s && s > b, f.id);
    assert.equal(medalFor(f, g), 'guld'); assert.equal(medalFor(f, s), 'silver'); assert.equal(medalFor(f, b), 'brons');
    assert.equal(medalFor(f, f.better === 'low' ? b + 1 : b - 1), null);
  }
  assert.ok(isBetter(def('ytan'), 40, 30) && !isBetter(def('floden'), 60, 50) && isBetter(def('tyst'), 10, null));
  assert.equal(show(def('floden'), 72.4), '1:12'); assert.equal(showLimit(def('tyst'), 110), '110 m'); assert.equal(showLimit(def('floden'), 50), '50 s');
});
test('klockan går först från första ringen, och en missad ring kostar tre sekunder', () => {
  const r = new FlightRun(def('floden')), [a, b] = def('floden').goals;
  const vid = (g, s, u = 0) => plan(g.x + g.dir[0] * s - g.dir[1] * u, g.y, g.z + g.dir[1] * s + g.dir[0] * u);
  r.update(1, vid(a, -60)); assert.equal(r.time, 0);
  r.update(1, vid(a, 5)); assert.equal(r.next, 1); assert.ok(r.running);
  r.update(1, vid(b, -20, 50)); r.update(1, vid(b, 5, 50));
  assert.equal(r.next, 2); assert.equal(r.time, 2 + 3); assert.equal(r.events.at(-1).type, 'miss');
});
test('posten måste släppas lågt, och landningen räknas bara hemma', () => {
  const r = new FlightRun(def('posten')), g = r.goal;
  r.update(1, plan(g.x, g.ceiling + 50, g.z)); assert.equal(r.next, 0); assert.equal(r.events.at(-1).type, 'high');
  r.update(1, plan(g.x, g.ceiling - 20, g.z)); assert.equal(r.next, 1);
  r.update(1, plan(g.x, 40, g.z, { onGround: true }), {}); assert.ok(!r.done);
  r.update(1, plan(HOME.x, HOME.y, HOME.z, { onGround: true }), {}); assert.ok(r.done);
});
test('Tyst hem slutar utan resultat om planet tar i eller landar fel', () => {
  const a = new FlightRun(def('tyst')); a.update(1, plan(0, 90, 900, { crashed: true })); assert.equal(a.events.at(-1).value, null);
  const b = new FlightRun(def('tyst')); b.update(1, plan(0, 90, 900)); b.update(1, plan(0, 72, 900, { onGround: true }), {}); assert.equal(b.events.at(-1).value, null);
});
