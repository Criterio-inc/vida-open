// Landningsregler: när får hjulen ta mark utan att planet kraschar?
// Rena funktioner utan beroenden, så att de går att prova i node.
//
// Planet landar när vingarna är plana, nosen ligger ungefär i våg och marken inte lutar för mycket.
// I landningsfart tål stället en hård sättning. Med nosen i våg sjunker planet 4 till 6 m/s
// i den farten, och uppåt 8 m/s en stund efter att det har saktat in för mycket. Allt det ska
// gå att landa på. Ju fortare det går, desto mindre tål stället.
export const LAND_SPEED = 160 / 3.6; // m/s, högsta fart där stället tål som mest
const FAST = 200 / 3.6; // från den här farten gäller den stränga gränsen
export const SINK_SOFT = 1.5; // m/s, mjuk landning
export const SINK_FIRM = 4.2; // m/s, hårdare än så här känns i hela planet
export const SINK_MAX = 9; // m/s, mer än så här håller inte stället
export const BANK_MAX = 0.35; // radianer, annars tar vingspetsen i
export const PITCH_MIN = -0.14; // radianer, annars slår nosen i
export const PITCH_MAX = 0.4; // radianer, annars slår stjärten i
export const SLOPE_MAX = 0.32; // höjdmeter per meter

// Största sjunkfart som stället tål vid en viss fart genom luften
export function maxSink(speed) {
  const t = Math.min(1, Math.max(0, (speed - LAND_SPEED) / (FAST - LAND_SPEED)));
  return SINK_MAX - (SINK_MAX - SINK_FIRM) * t;
}

// speed: fart genom luften (m/s). sink: sjunkfart (m/s, positiv nedåt). bank och pitch i radianer.
// slope: markens lutning. stalled: 0 till 1, hur överstegrat planet är.
// Svaret är { ok: true, grade: 'soft' | 'firm' | 'hard' } eller { ok: false, reason }.
export function judgeTouchdown({ speed, sink, bank, pitch, slope = 0, stalled = 0 }) {
  // Ett överstegrat plan tappar nosen eller en vinge. Då är grundfelet farten, inte läget.
  const fail = (reason) => ({ ok: false, reason: stalled > 0.5 && reason !== 'slope' ? 'slow' : reason });
  if (slope > SLOPE_MAX) return fail('slope');
  if (Math.abs(bank) > BANK_MAX) return fail('bank');
  if (pitch < PITCH_MIN) return fail('noseLow');
  if (pitch > PITCH_MAX) return fail('noseHigh');
  if (sink > SINK_MAX) return fail('steep');
  // Hade gått bra i landningsfart, men inte så här fort
  if (sink > maxSink(speed)) return fail('fast');
  return { ok: true, grade: sink <= SINK_SOFT ? 'soft' : sink <= SINK_FIRM ? 'firm' : 'hard' };
}

// Nosen, en vingspets eller stjärten tog i marken innan hjulen gjorde det.
// Svaret är skälet, eller undefined när det inte var ett landningsförsök utan en ren störtning.
export function hullReason(part, { speed, sink, bank, pitch, stalled = 0 }) {
  if (speed > FAST || sink > 12) return undefined;
  if (stalled > 0.5) return 'slow';
  if (part === 'wing') return Math.abs(bank) > 0.2 ? 'bank' : 'slope';
  if (part === 'nose') return pitch < -0.05 ? 'noseLow' : 'slope';
  return pitch > 0.25 ? 'noseHigh' : 'slope';
}

// Landningsmätarna tonas fram när planet sjunker mot marken och försvinner när det stiger.
// shown: om de syns nu. agl: hjulens höjd över marken (m). climb: stigfart (m/s, utjämnad).
// groundTime: sekunder sedan hjulen tog mark.
export function approachShown(shown, { agl, climb, onGround, groundTime = 0 }) {
  if (onGround) return shown && groundTime < 2.5; // står kvar en stund efter sättningen
  if (shown) return climb < 1.5 && agl < 60;
  return agl < 40 && climb < -0.5;
}

// Farten som mätaren ber spelaren hålla: över den nedre gränsen bär vingarna, under den övre tål stället mest
export const SPEED_BAND = { lo: 95 / 3.6, hi: LAND_SPEED };

// Vad som behöver rättas till just nu för att sättningen ska hålla, eller null när allt stämmer.
// Vingar och nos spelar roll först nära marken, på väg ner får man svänga.
export function approachAdvice({ speed, sink, bank, pitch, agl, stalled = 0 }) {
  const near = agl < 15;
  const v = judgeTouchdown({ speed, sink: Math.max(0, sink), bank: near ? bank : 0, pitch: near ? pitch : 0, stalled });
  if (!v.ok) return v.reason;
  if (speed > SPEED_BAND.hi) return 'fast';
  if (speed < SPEED_BAND.lo) return 'slow';
  return null;
}
