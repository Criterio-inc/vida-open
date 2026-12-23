// Felsökningskrok: stega simuleringen för hand i en dold förhandsvisning, flytta planet och ta provbilder.
import * as THREE from 'three';
import { height, WATER_LEVEL, biomeWeights, riverX } from './world/heightfield.js';

const $ = (id) => document.getElementById(id);

export function installDebug({ simulate, composer, painter, rebase, crashed, clearCrash, ...parts }) {
  const { flight, input, chase, renderer, streamer, env } = parts;
  window.VIDA = {
    ...parts, composer, painter, simulate,
    drive(n = 60, dt = 1 / 60) { for (let i = 0; i < n; i++) simulate(dt); renderer.shadowMap.needsUpdate = true; painter.draw(); return { pos: flight.pos.toArray().map(Math.round), v: Math.round(flight.airspeed), agl: Math.round(flight.agl), crashed: crashed() }; },
    place(x, z, agl = 5, heading = 0, speed = 30, throttle = 0.1) {
      flight.reset({ x, z, y: Math.max(height(x, z), WATER_LEVEL) + 1.75 + agl, heading, speed });
      flight.throttle = throttle; flight.crashed = false; flight.events.length = 0; clearCrash(); chase.ready = false;
    },
    async teleport(x, z, agl = 60, heading = 0, speed = 50, throttle = 0.7) {
      this.place(x, z, agl, heading, speed, throttle);
      rebase(true);
      await streamer.warmup(flight.pos);
    },
    height, biomeWeights, riverX,
    // Fast vinkel i ravinen för stilprov: samma bild varje gång
    // nära = true: tätt intill klippväggen, som i Pärs bild
    async shot(hour = 15.2, nara = false) {
      const off = nara ? -105 : 25;
      const z = -2300, x = riverX(z) + off, xa = riverX(z - 10) + off, hd = Math.atan2(-(xa - x), 10) + 0.1;
      await this.teleport(x, z, 0, hd, 1, 0.7);
      this.cruise = { dx: 0, dz: 0, speed: 0 };
      flight.pos.y = nara ? Math.max(height(x, z), WATER_LEVEL) + 45 : 30;
      flight.quat.setFromEuler(new THREE.Euler(0.02, hd + 0.02, -0.25, 'YXZ'));
      flight.vel.set(0, 0, -1).applyQuaternion(flight.quat).multiplyScalar(55);
      flight.onGround = false;
      chase.mode = 0; chase.ready = false;
      env.state.hour = hour; env.state.speed = 0;
      for (const id of ['loading', 'help', 'intro', 'place', 'toast', 'score', 'tricks', 'approach', 'guide']) $(id).style.display = 'none';
      this.drive(40);
    },
    key(code, on = true) { on ? input.down.add(code) : input.down.delete(code); },
  };
}
