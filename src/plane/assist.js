// Flyghjälpen på telefonen: spaken anger hur mycket planet ska luta och stiga,
// och planet håller det av sig självt. Släpper man spaken rätar det upp sig och
// flyger rakt fram. Rena funktioner, så att de går att prova i node.
const G = 9.81;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const BANK_FULL = 1.0;   // radianer lutning vid fullt utslag (57 grader)
export const CLIMB_FULL = 0.42; // radianer stigning eller dykning vid fullt utslag (24 grader)

// Vilken banvinkel (stigning, radianer) planet ska hålla
export function climbTarget({ stick, speed, throttle, agl, sinceTakeoff }) {
  let g = stick * CLIMB_FULL;
  // Utan gas glider planet lugnt nedåt när spaken är i mitten
  g -= 0.09 * clamp(1 - throttle / 0.35, 0, 1) * (1 - Math.min(1, Math.abs(stick)));
  // Nystartat med gasen i: stig av sig självt en bit
  if (sinceTakeoff < 6 && throttle > 0.6) g = Math.max(g, 0.12);
  // Låg fart: sänk nosen lite i stället för att överstegra
  g -= clamp((31 - speed) / 9, 0, 1) * (0.1 + Math.max(0, g));
  // Nära marken: flyt ut, så att sättningen blir mjuk
  return Math.max(g, -(0.035 + Math.max(0, agl) * 0.013));
}

// Rotationshastigheter (rad/s) som för planet mot det spaken ber om
export function assistRates({ pitch, roll, speed, bank, climb, alpha, throttle, agl, sinceTakeoff, q, S, mass, cl0, cla }) {
  const load = (n) => (n * mass * G / Math.max(q * S, 1) - cl0) / cla; // anfallsvinkeln som ger lasten n
  // Luta aldrig mer än vingarna orkar bära, och inte alls mycket alldeles över marken
  const nMax = Math.max(1.02, q * S * (cl0 + cla * 0.2) / (mass * G));
  const most = Math.min(BANK_FULL, Math.acos(Math.min(1, 1.05 / nMax)) + 0.12, 0.25 + Math.max(0, agl) * 0.07);
  const wantBank = clamp(roll * BANK_FULL, -most, most);
  const g = climbTarget({ stick: pitch, speed, throttle, agl, sinceTakeoff });
  const cb = Math.max(0.45, Math.cos(bank));
  const wantAlpha = clamp(load(1 / cb) + (g - climb) * 0.75, -0.12, 0.21);
  const turn = speed > 10 ? G / speed : 0;
  return {
    roll: clamp((wantBank - bank) * 3, -1.7, 1.7),
    pitch: clamp((wantAlpha - alpha) * 5 + turn * Math.tan(clamp(bank, -1.1, 1.1)) * Math.sin(bank), -1.1, 1.1),
    yaw: turn * Math.sin(bank),
  };
}
