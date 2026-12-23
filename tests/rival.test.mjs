import test from 'node:test';
import assert from 'node:assert/strict';
import './pilot.mjs';
const { flights } = await import('../src/flights/list.js');
const { rivalPath, rivalTime, onPath, lead } = await import('../src/flights/rival.js');
const { height, WATER_LEVEL } = await import('../src/world/heightfield.js');
const { insideOpening, toArchLocal } = await import('../src/world/arches.js');
const { toHome } = await import('../src/world/home.js');
const THREE = await import('three');
for (const id of ['floden', 'valven', 'posten']) test(`rivalens väg i ${id} går genom målen och aldrig in i marken`, () => {
  const def = flights().find((f) => f.id === id), p = rivalPath(def);
  let low = Infinity, at = null, steep = 0;
  p.pts.forEach((q, i) => {
    const h = toHome(q.x, q.z), landing = id === 'posten' && i > p.pts.length / 2 && h.v > -300, start = id !== 'floden' && i < 10;
    const c = q.y - Math.max(WATER_LEVEL, height(q.x, q.z)); if (!landing && !start && c < low) { low = c; at = [i, Math.round(q.x), Math.round(q.y), Math.round(q.z)]; }
    if (i) steep = Math.max(steep, Math.abs(q.y - p.pts[i - 1].y) / p.step);
  });
  const speed = [0, 1, 2].map((k) => Math.round((p.end - p.from) / rivalTime(id, [null, 'brons', 'guld'][k])));
  if (process.env.VISA) console.log(id, 'längd', Math.round(p.end), 'm/s', speed.join('/'), 'lägst', low.toFixed(1), at, 'brant', steep.toFixed(2), 'mål', p.goals.map(Math.round).join(' '), 'kvar', Math.round(p.length - p.end));
  assert.ok(low > 5, `lägst ${low.toFixed(1)} vid ${at}`); assert.ok(steep < 0.75, `brant ${steep}`);
  assert.ok(speed[0] > 26 && speed[2] < 75, `fart ${speed}`);
  const o = { pos: new THREE.Vector3(), dir: new THREE.Vector3(), bank: 0 };
  def.goals.forEach((g, i) => {
    onPath(p, p.goals[i], o); if (i) assert.ok(p.goals[i] > p.goals[i - 1] + 50, 'målen i ordning');
    if (g.arch) assert.ok(insideOpening(g.arch, toArchLocal(g.arch, o.pos.x, o.pos.z).u, o.pos.y - g.arch.base), `utanför valvet ${i}`);
    if (g.type === 'ring') assert.ok(o.pos.distanceTo(new THREE.Vector3(g.x, g.y, g.z)) < g.r, `utanför ringen ${i}`);
  });
});
test('rivalen blir snabbare när du tar medaljer, och tidsskillnaden räknas rätt', () => {
  for (const id of ['floden', 'valven', 'posten']) assert.ok(rivalTime(id, null) > rivalTime(id, 'brons') && rivalTime(id, 'brons') > rivalTime(id, 'silver'));
  assert.equal(rivalTime('tyst', null), null);
  assert.ok(Math.abs(lead({ goals: [0, 50, 100], from: 0, end: 100 }, 60, 1, 28) - 2) < 1e-9);
});
