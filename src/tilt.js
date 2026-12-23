// Telefonens lutning till styrvärden. Ren matematik utan DOM, så att den går att testa i node.
// Telefonen hålls på bredden som en ratt: vrid för att rolla, luta toppen bort för att sänka nosen.
const D = Math.PI / 180;

// Världens upp-riktning i skärmens koordinater (x höger, y upp, z ut ur skärmen).
// beta och gamma kommer från deviceorientation, angle är skärmens vridning moturs i grader.
export function upOnScreen(beta, gamma, angle) {
  const b = beta * D, g = gamma * D, a = angle * D;
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), uz = Math.cos(b) * Math.cos(g);
  return [ux * Math.cos(a) - uy * Math.sin(a), ux * Math.sin(a) + uy * Math.cos(a), uz];
}

// wheel: hur mycket telefonen är vriden som en ratt (positivt = medurs, höger).
// lean: hur långt bakåt skärmen lutar (0 = stående, 90 = liggande med skärmen upp).
export function tiltAngles([x, y, z]) {
  return { wheel: Math.atan2(-x, y) / D, lean: Math.atan2(z, Math.hypot(x, y)) / D };
}

// Webbläsarna är inte överens om åt vilket håll vinkeln räknas. När spelaren håller
// telefonen rakt ska upp peka mot skärmens överkant, så vi väljer det tecken som ger det.
export function pickSign(beta, gamma, angle) {
  if (!angle) return 1;
  return upOnScreen(beta, gamma, angle)[1] >= upOnScreen(beta, gamma, -angle)[1] ? 1 : -1;
}

const WHEEL_FULL = 32; // grader för fullt utslag
const LEAN_FULL = 22;
const DEAD = 0.07;

function shape(v) {
  const a = Math.abs(v);
  if (a < DEAD) return 0;
  return Math.sign(v) * Math.min(1, (a - DEAD) / (1 - DEAD)) ** 1.25;
}

// Styrvärden i samma skala som tangenterna: roll +1 = höger, pitch −1 = nosen ner.
export function tiltToStick({ wheel, lean }, neutralLean) {
  return { roll: shape(wheel / WHEEL_FULL), pitch: shape(-(lean - neutralLean) / LEAN_FULL) };
}

// Tummens avstånd från spakens mitt (pixlar) till styrvärden. Lugnt kring mitten, fullt utslag vid kanten.
// Dra uppåt för att stiga. x och y är var knoppen ska ritas.
export function thumbToStick(dx, dy, reach) {
  const d = Math.hypot(dx, dy), k = d > reach ? reach / d : 1;
  const x = dx * k, y = dy * k, r = Math.min(1, d / reach);
  const dead = 0.1, out = r <= dead ? 0 : ((r - dead) / (1 - dead)) ** 1.5;
  return { x, y, roll: d ? (dx / d) * out : 0, pitch: d ? (-dy / d) * out : 0 };
}
