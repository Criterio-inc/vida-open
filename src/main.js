import * as THREE from 'three';
import { STYLE, MOBILE } from './style.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { WorldStreamer, BIG } from './world/streamer.js';
import { createEnvironment } from './world/environment.js';
import { spawnPoint, height, WATER_LEVEL, biomeWeights, riverX } from './world/heightfield.js';
import { createPlaneModel } from './plane/model.js';
import { Flight } from './plane/flight.js';
import { ChaseCamera } from './camera.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Trail, Particles, speedBlurPass, gradePass } from './effects.js';
import { Weather } from './weather.js';
import { Music } from './music.js';
import { Birds } from './birds.js';
import { BIOME_NAMES } from './names.js';
import { Places, moodAt, showPlace } from './places.js';
import { createScore } from './score.js';
import { Discovery } from './discovery.js';
import { GameMap } from './map.js';
import { PhotoMode } from './photo.js';
import { createMenu } from './menu.js';
import { createTouch } from './touch.js';
import { createApproach } from './landingHud.js';
import { Rings } from './rings.js';
import { Tricks } from './tricks.js';
import { TreeClipper } from './treeClip.js';
import { WindField } from './world/wind.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
// Telefonen ritar med lägre upplösning än skärmen, annars blir det tre gånger så många pixlar
const maxDpr = Math.min(devicePixelRatio, MOBILE ? 1.5 : 2);
let dpr = maxDpr;
renderer.setPixelRatio(dpr);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.78;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.5, 60000);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const blur = speedBlurPass();
composer.addPass(blur);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.3, 0.6, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = gradePass();
composer.addPass(grade);

// Fönstret kan byta storlek och pixeltäthet (till exempel när det flyttas till en annan skärm)
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(dpr);
  composer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});

// Flytande origo: allt i världen ligger i en grupp som flyttas så att
// kameran alltid är nära (0,0,0) i renderkoordinater. Simuleringen räknar i världskoordinater.
const world = new THREE.Group();
scene.add(world);
const origin = new THREE.Vector3();

const spawn = spawnPoint();
const streamer = new WorldStreamer(world);
const env = createEnvironment(scene, world, renderer, streamer.origin);
const plane = createPlaneModel();
world.add(plane.root);
const flight = new Flight();
const wind = new WindField();
flight.windField = wind;
flight.solids = streamer.solids;
flight.reset(spawn);
const chase = new ChaseCamera(camera);
const input = new Input();
const sound = new Sound();
const touch = MOBILE ? createTouch({ input, getThrottle: () => flight.throttle, toast: (t, ms) => toast(t, ms) }) : null;
const approach = createApproach();
const trails = [new Trail(world), new Trail(world)];
const particles = new Particles(world, 3200);
const weather = new Weather(scene, world);
const music = new Music();
const birds = new Birds(world);
let timeWarp = 0;
const discovery = new Discovery(world, streamer.solids, {
  toast: (t, ms) => toast(t, ms),
  place: (n, sub) => showPlace(n, sub),
  chime: (k) => music.chime(k),
  score: (p, label) => award(p, label),
});
const gameMap = new GameMap($('map'));

// Poäng: konster, ringar, valv och landningsplatser
const award = createScore(discovery);
const rings = new Rings(world, {
  place: (n, sub) => showPlace(n, sub),
  toast: (t, ms) => toast(t, ms),
  chime: (k, step) => music.chime(k, step),
  score: (p, label) => award(p, label),
  persist: () => discovery.persist(),
}, discovery.save);
const tricks = new Tricks((name, points) => { award(points, name); music.chime('trick'); });
const photo = new PhotoMode(camera, grade);
// Trädklippning: poäng som växer när man klipper flera i rad, krasch mot stammen
const treeClip = new TreeClipper(world, particles, (combo) => {
  sound.crunch();
  award(75 * combo, combo > 1 ? `Trädklipp ×${combo}` : 'Trädklipp');
  chase.shake = Math.min(1, chase.shake + 0.35);
}, () => { if (!flight.crashed) flight.crash('terrain', flight.pos.clone()); });
streamer.onVeg = (key, meshes, x0, z0) => treeClip.add(key, meshes, x0, z0);
streamer.onVegRemove = (key) => treeClip.remove(key);
addEventListener('resize', () => gameMap.open && gameMap.resize());

// Kantmenyn
let quitting = false;
function setPaused(p) {
  paused = p;
  menu.setPaused(p);
  toast(p ? 'Paus' : 'Vidare', 1200);
}
function openMap() { if (!gameMap.open && !photo.active) { discovery.flush(); gameMap.show(flight.pos); } }
// Kartan stängs med K, Esc, stängknappen eller ett klick var som helst på den
$('map').addEventListener('mousedown', (e) => e.preventDefault());
$('map').addEventListener('click', () => gameMap.hide());
function quit() {
  discovery.flush();
  // Mac-appen stänger fönstret (och därmed appen). Webbsidan kan inte stänga sin flik,
  // så den tonar ut till omslaget och väntar på en tangent.
  const tauriWin = window.__TAURI__?.window?.getCurrentWindow?.();
  if (tauriWin) { tauriWin.close(); return; }
  quitting = true;
  paused = true;
  sound.ctx?.suspend();
  $('farewell').classList.add('show');
}
const menu = createMenu({
  pause: () => setPaused(!paused),
  map: () => (gameMap.open ? gameMap.hide() : openMap()),
  photo: () => { if (!photo.active && !gameMap.open && crashT <= 0) photo.enter(flight, chase); },
  quit: () => quit(),
});

function rebase(force = false) {
  const p = flight.pos;
  if (!force && Math.abs(p.x - origin.x) < 2 * BIG && Math.abs(p.z - origin.z) < 2 * BIG) return;
  origin.set(Math.round(p.x / BIG) * BIG, 0, Math.round(p.z / BIG) * BIG);
  world.position.set(-origin.x, 0, -origin.z);
  streamer.setOrigin(origin.x, origin.z);
}

// Varför en landning slutade i krasch. Texten står kvar en stund efter omstarten.
const LANDING_WHY = {
  slope: 'Marken lutar för mycket',
  bank: 'Vingarna var inte plana',
  noseLow: 'Nosen pekade nedåt',
  noseHigh: 'Nosen pekade för högt',
  steep: 'För brant inflygning',
  fast: 'För hög fart · landa under 160 km/h',
  slow: 'För låg fart',
};
let crashWhy = false;
let brakeHint = MOBILE ? -1 : 0; // sekunder kvar till tipset om bromsen, −1 när det är förbrukat

let showHud = false;
let started = false;
let paused = false;
let crashT = 0;
const crumbs = [];
let crumbT = 0;

function toast(text, ms = 2200) {
  const el = $('toast');
  el.textContent = text;
  el.style.opacity = 1;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.style.opacity = 0), ms);
}

input.onAny = () => {
  sound.start();
  music.start(sound.ctx, sound.master);
  if (!started) return;
};

function rewind(seconds = 5) {
  const k = Math.min(crumbs.length - 1, Math.round(seconds));
  if (k < 0) { flight.reset(spawn); return; }
  const s = crumbs[crumbs.length - 1 - k];
  if (!s) { flight.reset(spawn); return; }
  crumbs.length = Math.max(0, crumbs.length - 1 - k);
  flight.restore(s);
  trails.forEach((t) => t.clear());
  chase.ready = false;
}

function handleKeys() {
  if (quitting) {
    if (input.pressed.size) {
      quitting = false;
      $('farewell').classList.remove('show');
      sound.ctx?.resume();
      setPaused(false);
      input.pressed.clear();
    }
    return;
  }
  const modal = gameMap.open || photo.active;
  if (!modal && input.took('KeyC')) toast({ chase: 'Jaktkamera', far: 'Fjärran', cockpit: 'Cockpit' }[chase.cycle()]);
  if (input.took('KeyI')) { input.invertPitch = !input.invertPitch; toast(input.invertPitch ? '↑ lyfter nosen' : '↑ sänker nosen (pilotstil)'); }
  if (input.took('Tab')) { showHud = !showHud; $('hud').classList.toggle('hidden', !showHud); document.body.classList.toggle('hudon', showHud); }
  if (input.took('KeyH')) $('help').classList.toggle('hidden');
  if (input.took('KeyM')) toast(sound.toggle() ? 'Ljud av' : 'Ljud på');
  if (input.took('KeyV')) toast(sound.toggleVario() ? 'Variometer på' : 'Variometer av');
  if (input.took('KeyT')) { timeWarp += 1; }
  if (input.took('KeyY')) toast(weather.cycle(), 2000);
  if (input.took('KeyU')) toast(music.toggle() ? 'Musik på' : 'Musik av');
  if (input.took('KeyK') && !photo.active) { if (gameMap.open) gameMap.hide(); else openMap(); }
  if (input.took('KeyF') && !gameMap.open && crashT <= 0) { if (photo.active) { photo.exit(); chase.ready = false; } else photo.enter(flight, chase); }
  if (!modal && input.took('KeyR') && !crashT) rewind(5);
  if (input.took('Escape')) {
    if (gameMap.open) { gameMap.hide(); return; }
    if (photo.active) { photo.exit(); chase.ready = false; return; }
    setPaused(!paused);
  }
  if (input.took('KeyP')) setPaused(!paused);
}

const _tip = new THREE.Vector3();
const _side = new THREE.Vector3();
const _v = new THREE.Vector3();

function effects(dt) {
  const q = flight.quat;
  const speed = flight.vel.length();
  // Vingspetsvirvlar: syns mer vid hög belastning och fart
  const a = THREE.MathUtils.clamp((flight.gLoad - 1.05) * 0.45 + (speed - 40) / 140, 0, 0.75) * (flight.onGround ? 0 : 1);
  _side.set(0, 1, 0).applyQuaternion(q);
  plane.tips.forEach((t, i) => {
    _tip.copy(t).applyQuaternion(q).add(flight.pos);
    trails[i].push(_tip, _side, a);
  });

  // Damm och stänk nära marken
  const agl = flight.agl;
  if (agl < 14 && speed > 8) {
    const hg = height(flight.pos.x, flight.pos.z);
    const overWater = hg < WATER_LEVEL + 0.2;
    const k = (1 - Math.max(0, agl) / 14) * Math.min(1, speed / 40);
    const n = Math.random() < k * dt * 60 ? (flight.onGround ? 2 : 1) : 0;
    for (let i = 0; i < n; i++) {
      const p = flight.pos.clone();
      p.x += (Math.random() - 0.5) * 6; p.z += (Math.random() - 0.5) * 6;
      p.y = Math.max(hg, WATER_LEVEL) + 0.3;
      _v.copy(flight.vel).multiplyScalar(0.15).add(new THREE.Vector3((Math.random() - 0.5) * 6, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 6));
      if (overWater) particles.emit(p, _v.setY(3 + Math.random() * 4), { color: '#ffffff', alpha: 0.55, size: 1.2, grow: 4, life: 1.0 });
      else particles.emit(p, _v, { color: '#e2bf92', alpha: 0.42, size: 2.5, grow: 9, life: 2.2 });
    }
  }

  airEffects(dt);

  // Första landningen: rullar planet vidare utan broms kommer ett tips
  if (brakeHint > 0) {
    if (input.brake) brakeHint = -1; // hittade bromsen själv
    else if (!flight.onGround || speed < 10) brakeHint = 0; // lyfte igen eller stannade: nytt försök vid nästa landning
    else if ((brakeHint -= dt) <= 0) { brakeHint = -1; toast('Mellanslag bromsar', 2800); }
  }

  for (const e of flight.events) {
    if (e.type === 'touchdown') {
      sound.thump(e.soft ? 0.5 : e.hard ? 1.5 : 1);
      if (e.hard) chase.shake = Math.min(1, chase.shake + 0.6);
      if (e.airTime > 3 && brakeHint === 0) brakeHint = 2.2;
      for (let i = 0; i < (e.hard ? 26 : 14); i++) {
        const p = flight.pos.clone(); p.y -= 1.6;
        particles.emit(p, new THREE.Vector3((Math.random() - 0.5) * 10, 1 + Math.random() * 3, (Math.random() - 0.5) * 10),
          { color: '#e2bf92', alpha: 0.5, size: 3, grow: 10, life: 2.5 });
      }
      if (e.airTime > 3 && !discovery.landed(flight, e.solid)) toast(e.solid ? 'Precisionslandning' : (e.soft ? 'Mjuk landning' : e.hard ? 'Hård landning' : 'Landad'), 1800);
    }
    if (e.type === 'crash') {
      sound.thump(1.6);
      if (LANDING_WHY[e.why]) { toast(LANDING_WHY[e.why], 3400); crashWhy = true; }
      const water = e.kind === 'water';
      for (let i = 0; i < 60; i++) {
        particles.emit(e.where, new THREE.Vector3((Math.random() - 0.5) * 24, Math.random() * 14, (Math.random() - 0.5) * 24).addScaledVector(flight.vel, 0.2),
          water ? { color: '#ffffff', alpha: 0.7, size: 2, grow: 8, life: 1.6 } : { color: '#c98d5e', alpha: 0.6, size: 4, grow: 16, life: 3 });
      }
    }
  }
}

// Ljus, glöd, färgton, fåglar, musik och ortnamn
const _fwd = new THREE.Vector3();
let blinkT = 0;
function atmosphere(dt) {
  const p = env.state.palette;
  renderer.toneMappingExposure = p.exposure;
  bloom.strength = p.bloom * (STYLE.paint ? 0.8 : 0.55) + weather.inCloud * 0.2;
  // Stil c: omslagets mjuka, disiga ton: dämpad mättnad och ljusa skuggor
  if (STYLE.paint && !photo.active) {
    const u = grade.uniforms;
    u.tintAmt.value = 0.2; u.sat.value = 1.07; u.lift.value = 0.0; u.vignette.value = 0.3;
  }
  grade.uniforms.shadowTint.value.copy(p.shadow);
  grade.uniforms.lightTint.value.copy(p.light);
  grade.uniforms.time.value += dt;
  streamer.night.value = p.windows;
  blinkT += dt;
  const lamp = streamer.town.lamp.mat;
  lamp.emissiveIntensity = 0.5 + p.windows * 3 * (0.55 + 0.45 * Math.sin(blinkT * 2.2));
  _fwd.set(0, 0, -1).applyQuaternion(flight.quat);
  birds.update(dt, flight.pos, _fwd, flight.pos);
  discovery.update(dt, flight, wind.base);
  rings.update(dt, flight);
  tricks.update(dt, flight);
  treeClip.update(dt, flight);

  // Musiken: miljö, flöde och natt
  const mood = moodAt(flight.pos.x, flight.pos.z);
  const low = THREE.MathUtils.clamp(1 - flight.agl / 35, 0, 1);
  const fast = THREE.MathUtils.clamp((flight.airspeed - 30) / 35, 0, 1);
  const lift = THREE.MathUtils.clamp((flight.air.lift - 1) / 4, 0, 1) * 0.5;
  music.update(mood, flight.onGround || crashT > 0 ? 0 : Math.max(low * fast, lift), p.windows);
  places.update(dt, flight.pos, mood);

  // Sandstorm: drivande damm runt planet
  if (weather.cur.dust > 0.2 && Math.random() < weather.cur.dust * dt * 30) {
    const q = flight.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 160, (Math.random() - 0.5) * 50, (Math.random() - 0.5) * 160));
    particles.emit(q, wind.base.clone().multiplyScalar(1.3), { color: '#b98a5c', alpha: 0.18, size: 10, grow: 25, life: 5, drag: 0.05 });
  }
}

const places = new Places(discovery);

// Fast fysiksteg för jämn känsla oavsett bildfrekvens
const STEP = 1 / 120;
let acc = 0;

// Vindens synliga tecken: dammvirvlar vid termik, sanddrev i hård vind, och små tips första gången
const seen = { thermal: false, sink: false, lee: false };
let devilT = 0;
function airEffects(dt) {
  if (!dt) return;
  devilT += dt;
  const p = flight.pos;
  // Dammvirvlar vid foten av termikblåsor i låg öken
  for (const th of wind.thermals) {
    if (!th.sand || th.w < 3 || th.life < 0.12 || th.life > 0.85) continue;
    const dx = th.x - p.x, dz = th.z - p.z;
    if (dx * dx + dz * dz > 1800 * 1800) continue;
    if (Math.random() > dt * 40) continue;
    const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 5;
    const y = height(th.x, th.z) + Math.random() * 6;
    const pos = new THREE.Vector3(th.x + Math.cos(a) * r, y, th.z + Math.sin(a) * r);
    const v = new THREE.Vector3(-Math.sin(a) * 7, 8 + Math.random() * 7, Math.cos(a) * 7).addScaledVector(wind.base, 0.6);
    particles.emit(pos, v, { color: '#9c7552', alpha: 0.55, size: 3, grow: 10, life: 6, drag: 0.15 });
  }
  // Sanddrev längs marken när det blåser
  const ws = Math.hypot(flight.wind.x, flight.wind.z);
  if (ws > 7 && flight.agl < 40 && Math.random() < dt * (ws - 6) * 3) {
    const pos = p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 120, 0, (Math.random() - 0.5) * 120));
    pos.y = height(pos.x, pos.z) + 0.6;
    if (pos.y > WATER_LEVEL + 1) particles.emit(pos, flight.wind.clone().setY(0.3).multiplyScalar(1.2), { color: '#e4c49a', alpha: 0.22, size: 2, grow: 7, life: 3, drag: 0.1 });
  }
  // Diskreta tips första gången man möter luftens krafter
  const air = flight.air;
  if (!seen.thermal && air.lift > 2.2 && !flight.onGround) { seen.thermal = true; toast('Termik · cirkla för att stiga', 3200); }
  else if (!seen.sink && air.slope < -3 && !flight.onGround) { seen.sink = true; toast('Fallvind', 2200); }
  else if (!seen.lee && air.lee > 0.7 && air.turb > 3 && !flight.onGround) { seen.lee = true; toast('Turbulens i lä', 2200); }
}

function simulate(dt) {
  input.update(dt);
  handleKeys();
  // Kartan och fotoläget fryser världen
  if (gameMap.open) { gameMap.update(dt, input, flight, discovery.save); input.endFrame(); return; }
  if (photo.active) {
    const f = photo.update(dt, input, flight, origin);
    if (f) toast(f, 1200);
    grade.uniforms.time.value += dt;
    if (input.took('Enter') || input.took('Space')) { photo.snap(renderer, () => composer.render()); toast('Bild sparad', 1400); }
    input.endFrame();
    return;
  }
  if (!paused) wind.update(dt, flight.pos);
  if (paused) { input.endFrame(); return; }

  if (crashT > 0) {
    crashT -= dt;
    if (crashT <= 0.45 && !flight._restored) {
      $('fade').style.opacity = 1;
    }
    if (crashT <= 0) {
      rewind(5);
      flight.crashed = false;
      flight._restored = false;
      $('fade').style.opacity = 0;
      if (!crashWhy) toast('Igen', 1200);
      crashWhy = false;
    }
  } else if (window.VIDA?.cruise) {
    // Testautopilot: rak linje i hög fart för att prova strömningen
    const c = window.VIDA.cruise;
    flight.pos.x += c.dx * c.speed * dt; flight.pos.z += c.dz * c.speed * dt;
    flight.pos.y = Math.max(flight.pos.y, height(flight.pos.x, flight.pos.z) + 60);
    flight.vel.set(c.dx * c.speed, 0, c.dz * c.speed);
  } else {
    acc += dt;
    while (acc >= STEP) {
      flight.step(STEP, input);
      acc -= STEP;
      if (flight.crashed) { crashT = 1.1; break; }
    }
    // Brödsmulor för återstart, en per sekund i säker flygning
    crumbT += dt;
    if (crumbT > 1) {
      crumbT = 0;
      if (!flight.onGround && flight.agl > 12 && flight.stalled < 0.1 && flight.airspeed > 30) {
        crumbs.push(flight.snapshot());
        if (crumbs.length > 30) crumbs.shift();
      }
    }
  }

  plane.root.position.copy(flight.pos);
  plane.root.quaternion.copy(flight.quat);
  plane.root.visible = crashT <= 0;
  plane.update(dt, flight.rpm, env.state.palette.windows);
  effects(dt);
  flight.events.length = 0;
  particles.update(dt, renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
  rebase();
  streamer.update(flight.pos);
  chase.update(dt, flight, origin);
  // Tiden: T spolar fram en timme mjukt
  if (timeWarp > 0) { const step = Math.min(timeWarp, dt * 0.7); env.state.hour = (env.state.hour + step) % 24; timeWarp -= step; }
  weather.update(dt, flight.pos, camera.position, flight, env, wind, env.state.palette, origin);
  env.update(dt, flight.pos, camera.position, wind.thermals, wind.base);
  atmosphere(dt);
  sound.weatherNoise = weather.cur.rain * 0.12 + weather.cur.dust * 0.2 + weather.inCloud * 0.08;
  sound.update(flight);
  // Fartoskärpan är bara en antydan i kanterna, och först i riktigt hög fart
  blur.uniforms.strength.value = THREE.MathUtils.clamp((flight.airspeed - 60) / 50, 0, 1) * (chase.mode === 2 ? 0.15 : 0.3)
    + Math.max(0, (10 - flight.agl) / 10) * 0.12 * Math.min(1, flight.airspeed / 60);

  if (showHud) {
    $('hud-spd').textContent = Math.round(flight.airspeed * 3.6);
    $('hud-alt').textContent = Math.max(0, Math.round(flight.agl));
    $('hud-thr').textContent = Math.round(flight.throttle * 100);
    const w = flight.wind;
    $('hud-wind').textContent = Math.round(Math.hypot(w.x, w.z) * 3.6);
    // Pilen visar vart vinden blåser, relativt planets nos
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(flight.quat);
    const rel = Math.atan2(w.x, -w.z) - Math.atan2(fwd.x, -fwd.z);
    $('hud-arrow').style.transform = `rotate(${rel}rad)`;
    const lv = flight.air.lift + flight.air.slope;
    $('hud-vario').textContent = (lv >= 0 ? '+' : '') + lv.toFixed(1);
    const hr = env.state.hour;
    $('hud-time').textContent = `${String(Math.floor(hr)).padStart(2, '0')}.${String(Math.floor((hr % 1) * 60)).padStart(2, '0')}`;
  }
  approach.update(dt, flight, crashT > 0);
  input.endFrame();
}

let last = performance.now();
// Med den stora skuggkartan (stil b och c) ritas skuggorna om varannan bild:
// hela den fina terrängen ritas annars två gånger per bild.
renderer.shadowMap.autoUpdate = !STYLE.farShadows;
let frameNo = 0;
// På telefonen anpassas upplösningen efter hur snabbt bilderna hinner ritas
let perfT = 0, perfN = 0;
function adapt(real) {
  perfT += real; perfN++;
  if (perfT < 2) return;
  const ms = (perfT / perfN) * 1000;
  if (showHud) $('hud-fps').textContent = Math.round(1000 / ms);
  perfT = perfN = 0;
  if (!MOBILE) return;
  const next = ms > 24 ? Math.max(0.6, dpr - 0.15) : ms < 16.5 ? Math.min(maxDpr, dpr + 0.1) : dpr;
  if (Math.abs(next - dpr) < 0.01) return;
  dpr = next;
  renderer.setPixelRatio(dpr);
  composer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
}
function frame(now) {
  const real = (now - last) / 1000;
  const dt = Math.min(0.05, real);
  last = now;
  if (!paused) adapt(Math.min(real, 0.25));
  simulate(dt);
  touch?.update();
  if (STYLE.farShadows) renderer.shadowMap.needsUpdate = (frameNo++ % 2) === 0;
  composer.render();
  requestAnimationFrame(frame);
}

const bootStart = performance.now();
async function boot() {
  const bar = $('loadbar');
  rebase(true);
  const t0 = performance.now();
  await streamer.warmup(flight.pos, (p) => (bar.style.width = `${Math.round(p * 100)}%`));
  console.log('[vida] värld klar på', Math.round(performance.now() - t0), 'ms,', streamer.items.size, 'bitar');

  // Första bild innan vi visar något
  chase.update(0.016, flight, origin);
  env.update(0.016, flight.pos, camera.position);
  composer.render();
  // Låt omslaget stå kvar en stund, det är spelets titelbild
  const wait = 2800 - (performance.now() - bootStart);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  if (touch) await touch.gate($('loadtext'));
  $('loading').classList.add('hidden');
  $('intro').classList.remove('hidden');
  setTimeout(() => $('intro').classList.add('hidden'), 2600);
  setTimeout(() => showPlace(BIOME_NAMES.desert.name, BIOME_NAMES.desert.sub), 4200);
  if (!touch) setTimeout(() => $('help').classList.remove('hidden'), 1800);
  setTimeout(() => $('help').classList.add('hidden'), 14000);
  started = true;
  last = performance.now();
  requestAnimationFrame(frame);
}

// Felsökningskrok: stega simuleringen manuellt i en dold förhandsvisning
window.VIDA = {
  flight, input, chase, camera, scene, renderer, streamer, origin, particles, wind, env, weather, music, birds, discovery, gameMap, photo, sound, rings, tricks, treeClip, approach,
  drive(n = 60, dt = 1 / 60) { for (let i = 0; i < n; i++) simulate(dt); renderer.shadowMap.needsUpdate = true; composer.render(); return { pos: flight.pos.toArray().map(Math.round), v: Math.round(flight.airspeed), agl: Math.round(flight.agl), crashed: crashT > 0 }; },
  place(x, z, agl = 5, heading = 0, speed = 30, throttle = 0.1) {
    flight.reset({ x, z, y: Math.max(height(x, z), WATER_LEVEL) + 1.75 + agl, heading, speed });
    flight.throttle = throttle; flight.crashed = false; flight.events.length = 0; crashT = 0; chase.ready = false;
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
    chase.mode = 0; chase.ready = false;
    env.state.hour = hour; env.state.speed = 0;
    for (const id of ['loading', 'help', 'intro', 'place', 'toast', 'score', 'tricks', 'approach']) $(id).style.display = 'none';
    this.drive(40);
  },
  key(code, on = true) { on ? input.down.add(code) : input.down.delete(code); },
};

boot();
