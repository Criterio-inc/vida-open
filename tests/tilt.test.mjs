import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upOnScreen, tiltAngles, pickSign, tiltToStick } from '../src/tilt.js';

const near = (a, b, eps = 0.5) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('stående telefon på höjden: upp är skärmens överkant', () => {
  const t = tiltAngles(upOnScreen(90, 0, 0));
  near(t.wheel, 0); near(t.lean, 0);
});

test('liggande med skärmen upp: lean 90', () => {
  near(tiltAngles(upOnScreen(0, 0, 0)).lean, 90);
});

test('på bredden, vriden moturs (vinkel 90): rak och bakåtlutad 40 grader', () => {
  // Telefonens högerkant pekar upp och skärmen lutar bakåt: gamma −50 i webbläsarens mått
  const up = upOnScreen(0, -50, 90);
  const t = tiltAngles(up);
  near(t.wheel, 0); near(t.lean, 40);
});

test('tecknet väljs så att upp hamnar mot skärmens överkant', () => {
  assert.equal(pickSign(0, -50, 90), 1);
  assert.equal(pickSign(0, 50, 90), -1);
  assert.equal(pickSign(80, 0, 0), 1);
});

test('vrid medurs ger roll åt höger, luta toppen bort ger nosen ner', () => {
  const s = tiltToStick({ wheel: 20, lean: 50 }, 40);
  assert.ok(s.roll > 0.4);
  assert.ok(s.pitch < -0.3);
  const v = tiltToStick({ wheel: -40, lean: 20 }, 40);
  assert.equal(v.roll, -1);
  assert.ok(v.pitch > 0.8);
});

test('små skakningar runt nolläget ger inget utslag', () => {
  const s = tiltToStick({ wheel: 1.5, lean: 41 }, 40);
  assert.equal(s.roll, 0); assert.equal(s.pitch, 0);
});
