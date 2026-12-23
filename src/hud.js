// Instrumenten (Tab): fart, höjd, gas, vind, stigfart och klocka.
import * as THREE from 'three';
const $ = (id) => document.getElementById(id);
const fwd = new THREE.Vector3();

export function updateHud(flight, hour) {
  $('hud-spd').textContent = Math.round(flight.airspeed * 3.6);
  $('hud-alt').textContent = Math.max(0, Math.round(flight.agl));
  $('hud-thr').textContent = Math.round(flight.throttle * 100);
  const w = flight.wind;
  $('hud-wind').textContent = Math.round(Math.hypot(w.x, w.z) * 3.6);
  // Pilen visar vart vinden blåser, relativt planets nos
  fwd.set(0, 0, -1).applyQuaternion(flight.quat);
  const rel = Math.atan2(w.x, -w.z) - Math.atan2(fwd.x, -fwd.z);
  $('hud-arrow').style.transform = `rotate(${rel}rad)`;
  const lv = flight.air.lift + flight.air.slope;
  $('hud-vario').textContent = (lv >= 0 ? '+' : '') + lv.toFixed(1);
  $('hud-time').textContent = `${String(Math.floor(hour)).padStart(2, '0')}.${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`;
}
