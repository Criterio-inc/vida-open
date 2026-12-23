import test from 'node:test';
import assert from 'node:assert/strict';
import { loadChoices, rows } from '../src/settings.js';
test('standardvalen: flyghjälp bara på telefonen, inget inverterat', () => {
  assert.deepEqual(loadChoices(true, null), { invert: false, free: false, assist: true });
  assert.deepEqual(loadChoices(false, null), { invert: false, free: false, assist: false });
});
test('sparade val läses, och trasiga eller okända värden stör inte', () => {
  assert.deepEqual(loadChoices(true, '{"invert":true,"assist":false,"annat":1,"free":"ja"}'), { invert: true, free: false, assist: false });
  assert.deepEqual(loadChoices(true, '{trasig'), { invert: false, free: false, assist: true });
});
test('texten säger åt vilket håll spaken ska dras', () => {
  const t = rows(true)[0].text, d = rows(false)[0].text;
  assert.match(t(false), /uppåt/); assert.match(t(true), /nedåt/); assert.match(d(false), /ned/); assert.match(d(true), /upp/);
  assert.equal(rows(false).some((r) => r.id === 'tilt'), false);
});
