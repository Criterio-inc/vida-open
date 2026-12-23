import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
// Målningen ritas på en duk som inte finns i node; här räcker en tom
const ctx = new Proxy({}, { get: (t, k) => (k === 'canvas' ? { width: 1, height: 1 } : t[k] ?? (() => ({ addColorStop() {} }))), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
const { wing, Builder } = await import('../src/plane/parts.js');
const { createPlaneModel } = await import('../src/plane/model.js');

const tris = (g) => g.index.count / 3;
test('rodren skärs ur vingen utan att något försvinner eller dubbleras', () => {
  const o = { span: 9, chord: 1.4, flap: [0.14, 0.36] };
  const w = wing(o);
  const yta = (g) => { const p = g.attributes.position, i = g.index.array, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let s = 0; for (let k = 0; k < i.length; k += 3) { a.fromBufferAttribute(p, i[k]); b.fromBufferAttribute(p, i[k + 1]); c.fromBufferAttribute(p, i[k + 2]); s += b.sub(a).cross(c.sub(a)).length() / 2; } return s; };
  assert.equal(w.flaps.length, 2);
  assert.ok(w.flaps.every((f) => tris(f.geo) > 0));
  const hel = yta(wing({ ...o, flap: null }).geo), delar = yta(w.geo) + yta(w.flaps[0].geo) + yta(w.flaps[1].geo);
  assert.ok(Math.abs(hel - delar) / hel < 0.005, `${hel} mot ${delar}`);
});

// Bakkantens läge i planets ram efter ett fullt utslag
function kant(ctl, sort) {
  const orig = Builder.prototype.finish; let b;
  Builder.prototype.finish = function (o) { b = this; return orig.call(this, o); };
  const plan = createPlaneModel();
  Builder.prototype.finish = orig;
  const las = () => { plan.root.updateMatrixWorld(true); return b.rudders[sort].map((f) => ({ side: f.side, p: f.obj.localToWorld(new THREE.Vector3(0, 0, 0.3)) })); };
  const fore = las();
  for (let i = 0; i < 60; i++) plan.update(1 / 60, 40, 0, ctl);
  return las().map((e, i) => ({ side: e.side, d: e.p.sub(fore[i].p) }));
}
test('höjdrodret går upp när nosen ska upp', () => { for (const k of kant({ pitch: 1 }, 'elevator')) assert.ok(k.d.y > 0.05); });
test('höger sväng: höger skevroder upp, vänster ner', () => { for (const k of kant({ roll: 1 }, 'aileron')) assert.ok(k.d.y * k.side > 0.05); });
test('sidrodret går åt höger när nosen ska åt höger', () => { for (const k of kant({ yaw: 1 }, 'rudder')) assert.ok(k.d.x > 0.05); });
test('hjulen står kvar på marken när planet lutar bakåt på sporrhjulet', () => {
  const plan = createPlaneModel();
  for (let i = 0; i < 300; i++) plan.update(1 / 60, 6, 0, { ground: true });
  const lag = new THREE.Box3().setFromObject(plan.root, true).min.y;
  assert.ok(Math.abs(lag - plan.wheelY) < 0.06, `lägsta punkt ${lag}`);
});
