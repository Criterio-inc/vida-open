import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeTouchdown, hullReason, maxSink, approachShown, approachAdvice, LAND_SPEED, SINK_MAX, SINK_FIRM } from '../src/plane/landing.js';

const kmh = (v) => v / 3.6;
// En vanlig inflygning: 125 km/h, plana vingar, nosen i våg
const level = { speed: kmh(125), sink: 2, bank: 0, pitch: 0, slope: 0 };

test('rätt fart och plant läge: planet landar', () => {
  assert.deepEqual(judgeTouchdown(level), { ok: true, grade: 'firm' });
});

test('sjunkfarten avgör om landningen är mjuk, vanlig eller hård', () => {
  assert.equal(judgeTouchdown({ ...level, sink: 0.8 }).grade, 'soft');
  assert.equal(judgeTouchdown({ ...level, sink: 3 }).grade, 'firm');
  assert.equal(judgeTouchdown({ ...level, sink: 5.5 }).grade, 'hard');
});

test('nosen i våg i låg fart ger hög sjunkfart, och det ska gå att landa så', () => {
  // 110 km/h med nosen i våg: planet sjunker drygt 5 m/s. Förr var gränsen 4,2 och det blev krasch.
  assert.equal(judgeTouchdown({ ...level, speed: kmh(110), sink: 5.5 }).ok, true);
  assert.equal(judgeTouchdown({ ...level, speed: kmh(95), sink: 6.7 }).ok, true);
  // Har planet saktat in för mycket sjunker det uppåt 8 m/s med nosen i våg medan det tar fart igen
  assert.deepEqual(judgeTouchdown({ ...level, speed: kmh(110), sink: 7.9, pitch: -0.03 }), { ok: true, grade: 'hard' });
});

test('rakt ner i marken är en krasch oavsett fart', () => {
  assert.deepEqual(judgeTouchdown({ ...level, sink: 12 }), { ok: false, reason: 'steep' });
});

test('i hög fart tål stället mindre', () => {
  assert.equal(maxSink(LAND_SPEED), SINK_MAX);
  assert.equal(maxSink(kmh(100)), SINK_MAX);
  assert.equal(maxSink(kmh(200)), SINK_FIRM);
  assert.equal(maxSink(kmh(260)), SINK_FIRM);
  assert.ok(maxSink(kmh(180)) < SINK_MAX && maxSink(kmh(180)) > SINK_FIRM);
  // Samma sättning som går bra i 150 km/h blir en krasch i 210 km/h
  assert.equal(judgeTouchdown({ ...level, speed: kmh(150), sink: 5.5 }).ok, true);
  assert.deepEqual(judgeTouchdown({ ...level, speed: kmh(210), sink: 5.5 }), { ok: false, reason: 'fast' });
  // En dykning mot marken i marschfart: skälet är farten, inte vinkeln
  assert.deepEqual(judgeTouchdown({ ...level, speed: kmh(205), sink: 7.7, pitch: -0.12 }), { ok: false, reason: 'fast' });
  // En mjuk sättning går bra även i hög fart
  assert.equal(judgeTouchdown({ ...level, speed: kmh(210), sink: 2 }).ok, true);
});

test('vingarna måste vara plana, åt båda håll', () => {
  assert.equal(judgeTouchdown({ ...level, bank: 0.3 }).ok, true);
  assert.deepEqual(judgeTouchdown({ ...level, bank: 0.5 }), { ok: false, reason: 'bank' });
  assert.deepEqual(judgeTouchdown({ ...level, bank: -0.5 }), { ok: false, reason: 'bank' });
});

test('nosen får inte peka ner i marken eller för högt upp', () => {
  assert.deepEqual(judgeTouchdown({ ...level, pitch: -0.3 }), { ok: false, reason: 'noseLow' });
  assert.deepEqual(judgeTouchdown({ ...level, pitch: 0.6 }), { ok: false, reason: 'noseHigh' });
  assert.equal(judgeTouchdown({ ...level, pitch: 0.15 }).ok, true);
});

test('för brant mark går inte att landa på', () => {
  assert.deepEqual(judgeTouchdown({ ...level, slope: 0.5 }), { ok: false, reason: 'slope' });
  assert.equal(judgeTouchdown({ ...level, slope: 0.2 }).ok, true);
});

test('ett överstegrat plan som slår i kraschar för att farten var för låg', () => {
  assert.deepEqual(judgeTouchdown({ ...level, bank: 0.5, stalled: 0.9 }), { ok: false, reason: 'slow' });
  assert.deepEqual(judgeTouchdown({ ...level, pitch: -0.3, stalled: 0.9 }), { ok: false, reason: 'slow' });
  assert.deepEqual(judgeTouchdown({ ...level, sink: 12, stalled: 0.9 }), { ok: false, reason: 'slow' });
  // Men sjunker det rakt igenom med plana vingar räknas det som en hård landning
  assert.deepEqual(judgeTouchdown({ ...level, speed: kmh(85), sink: 5.5, stalled: 0.9 }), { ok: true, grade: 'hard' });
});

test('skrovet tar i före hjulen: skälet följer vilken del som tog i och hur planet låg', () => {
  const slow = { speed: kmh(130), sink: 3, bank: 0, pitch: 0 };
  assert.equal(hullReason('wing', { ...slow, bank: 0.6 }), 'bank');
  assert.equal(hullReason('nose', { ...slow, pitch: -0.2 }), 'noseLow');
  assert.equal(hullReason('tail', { ...slow, pitch: 0.45 }), 'noseHigh');
  // Planet låg rätt men marken reste sig
  assert.equal(hullReason('nose', slow), 'slope');
  assert.equal(hullReason('wing', slow), 'slope');
  assert.equal(hullReason('wing', { ...slow, bank: 0.6, stalled: 1 }), 'slow');
});

test('en störtning i hög fart är inget landningsförsök', () => {
  assert.equal(hullReason('nose', { speed: kmh(215), sink: 36, bank: 0, pitch: -0.8 }), undefined);
  assert.equal(hullReason('nose', { speed: kmh(130), sink: 20, bank: 0, pitch: -0.6 }), undefined);
});

test('mätarna kommer fram när planet sjunker mot marken', () => {
  assert.equal(approachShown(false, { agl: 30, climb: -1.5, onGround: false }), true);
  // Högt upp eller i planflykt nära marken syns de inte
  assert.equal(approachShown(false, { agl: 120, climb: -3, onGround: false }), false);
  assert.equal(approachShown(false, { agl: 30, climb: 0, onGround: false }), false);
});

test('mätarna står kvar i planflykt men försvinner när planet stiger', () => {
  assert.equal(approachShown(true, { agl: 20, climb: 0.4, onGround: false }), true);
  assert.equal(approachShown(true, { agl: 20, climb: 2.5, onGround: false }), false);
  assert.equal(approachShown(true, { agl: 70, climb: 0, onGround: false }), false);
});

test('mätarna står kvar en kort stund efter sättningen och visas inte vid start', () => {
  assert.equal(approachShown(true, { agl: 0, climb: 0, onGround: true, groundTime: 1 }), true);
  assert.equal(approachShown(true, { agl: 0, climb: 0, onGround: true, groundTime: 3 }), false);
  assert.equal(approachShown(false, { agl: 0, climb: 0, onGround: true, groundTime: 0 }), false);
  // Efter lyftet stiger planet: fortfarande inga mätare
  assert.equal(approachShown(false, { agl: 8, climb: 3, onGround: false }), false);
});

test('rådet under inflygningen följer landningsreglerna', () => {
  const ok = { speed: kmh(130), sink: 2, bank: 0, pitch: 0.05, agl: 10 };
  assert.equal(approachAdvice(ok), null);
  assert.equal(approachAdvice({ ...ok, speed: kmh(190) }), 'fast');
  assert.equal(approachAdvice({ ...ok, speed: kmh(85) }), 'slow');
  assert.equal(approachAdvice({ ...ok, sink: 11 }), 'steep');
  assert.equal(approachAdvice({ ...ok, bank: 0.5 }), 'bank');
  assert.equal(approachAdvice({ ...ok, pitch: -0.2 }), 'noseLow');
  // Högre upp får man svänga och sänka nosen utan anmärkning
  assert.equal(approachAdvice({ ...ok, agl: 30, bank: 0.5, pitch: -0.2 }), null);
  // Stiger planet för stunden räknas sjunkfarten som noll
  assert.equal(approachAdvice({ ...ok, sink: -3 }), null);
});
