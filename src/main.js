import * as THREE from 'three';
import { STYLE, MOBILE } from './style.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { WorldStreamer, BIG } from './world/streamer.js';
import { createEnvironment } from './world/environment.js';
import { height, WATER_LEVEL } from './world/heightfield.js';
import { homeStart, atHome } from './world/home.js';
import { HomeBase } from './base/base.js';
import { Guide } from './base/guide.js';
import { createPlaneModel } from './plane/model.js';
import { Flight } from './plane/flight.js';
import { ChaseCamera } from './camera.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Trail, Particles, speedBlurPass, gradePass } from './effects.js';
import { Weather } from './weather.js';
import { Music } from './music.js';
import { Birds } from './birds.js';
import { Places, moodAt, showPlace } from './places.js';
import { createScore } from './score.js';
import { Discovery } from './discovery.js';
import { GameMap } from './map.js';
import { PhotoMode } from './photo.js';
import { createMenu } from './menu.js';
import { Settings } from './settings.js';
import { createTouch } from './touch.js';
import { createApproach } from './landingHud.js';
import { Rings } from './rings.js';
import { Tricks } from './tricks.js';
import { TreeClipper } from './treeClip.js';
import { WindField } from './world/wind.js';
import { createWindSigns } from './windSigns.js';
import { updateHud } from './hud.js';
import { createPainter, warmUp } from './phoneRender.js';
import { Quality } from './quality.js';
import { installPhone, keepAwake } from './phone.js';
import { installDebug } from './debug.js';
import { createFlightEffects } from './flightEffects.js';
import { Flights } from './flights/flights.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
// Telefonen ritar med lägre upplösning än skärmen, annars blir det tre gånger så många pixlar
const quality = new Quality({ min: Math.min(devicePixelRatio, 1.3), max: Math.min(devicePixelRatio, MOBILE ? 1.5 : 2) });
let dpr = quality.dpr;
renderer.setPixelRatio(dpr);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.78;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.5, 60000);

const composer = new EffectComposer(renderer);
// Kantutjämning på telefonen. Bara målet som världen ritas i behöver den.
if (MOBILE) composer.renderTarget2.samples = 4;
composer.addPass(new RenderPass(scene, camera));
const blur = speedBlurPass();
blur.enabled = !MOBILE;
composer.addPass(blur);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.3, 0.6, 0.82);
composer.addPass(bloom);
// Glöden är mjuk ändå, telefonen räknar den i halva storleken
if (MOBILE) { const full = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => full(w / 2, h / 2); bloom.setSize(innerWidth * dpr, innerHeight * dpr); }
composer.addPass(new OutputPass());
const grade = gradePass();
composer.addPass(grade);

// Fönstret kan byta storlek och pixeltäthet (till exempel när det flyttas till en annan skärm)
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  resize();
});

// Flytande origo: allt i världen ligger i en grupp som flyttas så att
// kameran alltid är nära (0,0,0) i renderkoordinater. Simuleringen räknar i världskoordinater.
const world = new THREE.Group();
scene.add(world);
const origin = new THREE.Vector3();

const streamer = new WorldStreamer(world);
const env = createEnvironment(scene, world, renderer, streamer.origin);
const plane = createPlaneModel();
world.add(plane.root);
const flight = new Flight();
const wind = new WindField();
flight.windField = wind;
flight.solids = streamer.solids;
flight.reset(homeStart());
const chase = new ChaseCamera(camera);
chase.eye.copy(plane.eye);
chase.settle();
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
const gameMap = new GameMap($('map'), () => goHome());
const base = new HomeBase(world, streamer);
const airEffects = createWindSigns({ flight, wind, particles, toast: (t, ms) => toast(t, ms) });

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
const guide = new Guide(discovery, {
  place: (n, sub) => showPlace(n, sub), chime: (k) => music.chime(k), score: (p, label) => award(p, label),
  // Tangenterna visas i lugn och ro när planet har kommit upp
  help: () => { if (touch) { touch.steerTip(); return; } $('help').classList.remove('hidden'); setTimeout(() => $('help').classList.add('hidden'), 12000); },
  touch: MOBILE, tilting: () => touch.tilting, inverted: () => input.invertPitch,
});
const photo = new PhotoMode(camera, grade);
const painter = createPainter({ renderer, scene, camera, composer, photo, size: sizeComposer });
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
  if (touch) keepAwake(!p);
  menu.setPaused(p);
  toast(p ? 'Paus' : 'Vidare', 1200);
}
function openMap() { if (!gameMap.open && !photo.active) { discovery.flush(); gameMap.show(flight.pos); } }
// Kartan stängs med K, Esc, stängknappen eller ett klick var som helst på den
$('map').addEventListener('mousedown', (e) => e.preventDefault());
$('map').addEventListener('click', () => { if (!gameMap.justOpened) gameMap.hide(); });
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
  home: () => goHome(),
  tours: () => tours.open(),
  settings: () => settings.show(),
  quit: () => quit(),
});

function rebase(force = false) {
  const p = flight.pos;
  if (!force && Math.abs(p.x - origin.x) < 2 * BIG && Math.abs(p.z - origin.z) < 2 * BIG) return;
  origin.set(Math.round(p.x / BIG) * BIG, 0, Math.round(p.z / BIG) * BIG);
  world.position.set(-origin.x, 0, -origin.z);
  streamer.setOrigin(origin.x, origin.z);
}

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
  const s = crumbs[crumbs.length - 1 - k];
  if (!s) { park(); return; }
  crumbs.length = Math.max(0, crumbs.length - 1 - k);
  flight.restore(s);
  trails.forEach((t) => t.clear());
  chase.ready = false;
}

// Planet ställs på banan hemma, med motorn på tomgång
function park() {
  flight.reset(homeStart());
  flight.crashed = false;
  crumbs.length = 0;
  input.throttleSet = null;
  trails.forEach((t) => t.clear());
  chase.settle();
}

// Till en annan plats: tona ut, ställ planet där med place(), bygg världen, tona in
let travelling = false;
async function travel(place) {
  if (travelling || photo.active || crashT > 0) return false;
  travelling = true;
  gameMap.hide();
  if (paused) setPaused(false);
  $('fade').style.opacity = 1;
  await new Promise((r) => setTimeout(r, 380));
  place();
  rebase(true);
  await streamer.warmup(flight.pos);
  travelling = false;
  $('fade').style.opacity = 0;
  return true;
}
async function goHome() {
  tours.cancel(true);
  if (await travel(park)) showPlace(HOME_NAME, HOME_SUB);
}
const HOME_NAME = 'Hemmabasen', HOME_SUB = 'hangaren vid floden';

const fx = createFlightEffects({ flight, plane, trails, particles, chase, sound, input, guide, discovery, crumbs, airEffects, toast });

// De fem frivilliga flygningarna
const tours = new Flights(world, camera, {
  flight, input, save: discovery.save, travel, park, toast, place: showPlace, score: award,
  persist: () => discovery.persist(), chime: (k, step) => music.chime(k, step),
  canOpen: () => started && !travelling && !photo.active && !gameMap.open && !settings.open && crashT <= 0,
  air: (o) => { park(); flight.reset(o); chase.rest = 0; chase.atRest = false; chase.ready = false; },
});

const settings = new Settings(MOBILE, {
  canOpen: () => started && !travelling && !photo.active && !gameMap.open && !tours.board.open && crashT <= 0,
  tilt: { get: () => !!touch?.tilting, set: (on) => touch.setTilt(on) },
  apply: (v, changed) => {
    input.invertPitch = v.invert; flight.assist = v.assist;
    award.off = tours.off = discovery.quiet = v.free;
    if (changed === 'free' && v.free) { tours.cancel(true); tours.board.hideResult(); }
  },
});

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
  if (input.took('KeyG') && !settings.open) { if (tours.board.open) tours.board.hide(); else tours.open(); }
  if (input.took('Enter') && tours.board.showing) tours.again();
  if (input.took('KeyO') || input.took('Settings')) { if (settings.open) settings.hide(); else settings.show(); }
  const modal = gameMap.open || photo.active || tours.board.open || settings.open;
  if (!modal && input.took('KeyC')) toast({ chase: 'Jaktkamera', far: 'Fjärran', cockpit: 'Cockpit' }[chase.cycle()]);
  if (input.took('KeyI')) { settings.toggle('invert'); toast(settings.rows[0].text(input.invertPitch)); }
  if (input.took('Tab')) { showHud = !showHud; $('hud').classList.toggle('hidden', !showHud); document.body.classList.toggle('hudon', showHud); }
  if (input.took('KeyH')) $('help').classList.toggle('hidden');
  if (input.took('KeyM')) toast(sound.toggle() ? 'Ljud av' : 'Ljud på');
  if (input.took('KeyV')) toast(sound.toggleVario() ? 'Variometer på' : 'Variometer av');
  if (input.took('KeyT')) { timeWarp += 1; }
  if (input.took('KeyY')) toast(weather.cycle(), 2000);
  if (input.took('KeyU')) toast(music.toggle() ? 'Musik på' : 'Musik av');
  if (input.took('KeyK') && !photo.active && !tours.board.open && !settings.open) { if (gameMap.open) gameMap.hide(); else openMap(); }
  if (input.took('KeyF') && !gameMap.open && !tours.board.open && !settings.open && crashT <= 0) { if (photo.active) { photo.exit(); chase.ready = false; } else photo.enter(flight, chase); }
  if (!modal && input.took('KeyR') && !crashT) rewind(5);
  if (input.took('Escape')) {
    if (settings.open) { settings.hide(); return; }
    if (tours.board.open) { tours.board.hide(); return; }
    if (gameMap.open) { gameMap.hide(); return; }
    if (photo.active) { photo.exit(); chase.ready = false; return; }
    setPaused(!paused);
  }
  if (input.took('KeyP')) setPaused(!paused);
  if (!modal && input.took('KeyB')) goHome();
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
  rings.update(dt, flight, !!tours.run || settings.val.free);
  tricks.update(dt, flight);
  treeClip.update(dt, flight);

  // Musiken: miljö, flöde och natt
  const mood = moodAt(flight.pos.x, flight.pos.z);
  const low = THREE.MathUtils.clamp(1 - flight.agl / 35, 0, 1);
  const fast = THREE.MathUtils.clamp((flight.airspeed - 30) / 35, 0, 1);
  const lift = THREE.MathUtils.clamp((flight.air.lift - 1) / 4, 0, 1) * 0.5;
  music.update(mood, flight.onGround || crashT > 0 ? 0 : Math.max(low * fast, lift), p.windows);
  if (!tours.run && !atHome(flight.pos.x, flight.pos.z)) places.update(dt, flight.pos, mood);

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

function simulate(dt) {
  if (travelling) { input.endFrame(); return; }
  input.update(dt);
  handleKeys();
  // Kartan och fotoläget fryser världen
  if (gameMap.open) { gameMap.update(dt, input, flight, discovery.save); input.endFrame(); return; }
  if (tours.board.open || settings.open) { input.endFrame(); return; }
  if (photo.active) {
    const f = photo.update(dt, input, flight, origin);
    if (f) toast(f, 1200);
    grade.uniforms.time.value += dt;
    if (input.took('Enter') || input.took('Space')) { photo.snap(renderer, () => painter.draw()); toast('Bild sparad', 1400); }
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
      if (!fx.why) toast('Igen', 1200);
      fx.why = false;
    }
  } else if (window.VIDA?.cruise) {
    // Testautopilot: rak linje i hög fart för att prova strömningen
    const c = window.VIDA.cruise;
    flight.pos.x += c.dx * c.speed * dt; flight.pos.z += c.dz * c.speed * dt;
    flight.pos.y = Math.max(flight.pos.y, height(flight.pos.x, flight.pos.z) + 60);
    flight.vel.set(c.dx * c.speed, 0, c.dz * c.speed);
  } else {
    tours.control();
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
  if (plane.pilot) plane.pilot.visible = !chase.cockpit || photo.active;
  plane.update(dt, flight.rpm, env.state.palette.windows, {
    ground: flight.onGround, pitch: input.pitch, roll: input.roll,
    yaw: THREE.MathUtils.clamp(input.yaw + input.roll * (flight.onGround ? 0.8 : 0.25), -1, 1),
  });
  tours.update(dt, env.state.palette.windows);
  fx.update(dt);
  flight.events.length = 0;
  particles.update(dt, renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
  rebase();
  streamer.update(flight.pos);
  base.update(dt, env.state.palette.windows, wind.base, flight.pos);
  guide.update(flight, !started || crashT > 0);
  chase.atRest = flight.onGround && atHome(flight.pos.x, flight.pos.z) && flight.throttle < 0.12;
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
    updateHud(flight, env.state.hour);
  }
  approach.update(dt, flight, crashT > 0 || (!!tours.run && tours.run.goal.type !== 'land')); // vid ringarna behövs inga landningsråd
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
  const next = quality.step(ms);
  if (Math.abs(next - dpr) >= 0.01) setDpr(next);
}
function setDpr(next) {
  dpr = next;
  resize();
}
function resize() {
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight);
  if (!painter.direct) sizeComposer();
}
function sizeComposer() {
  composer.setPixelRatio(dpr);
  composer.setSize(innerWidth, innerHeight);
}
function frame(now) {
  const t0 = performance.now();
  const real = (now - last) / 1000;
  const dt = Math.min(0.05, real);
  last = now;
  if (!paused) adapt(Math.min(real, 0.25));
  if (!window.VIDA.stopp) simulate(dt);
  touch?.update();
  if (STYLE.farShadows) renderer.shadowMap.needsUpdate = !window.VIDA.frys && (frameNo++ % (MOBILE && flight.agl > 12 ? 4 : 2)) === 0;
  painter.simMs = performance.now() - t0;
  painter.draw();
  painter.jsMs = performance.now() - t0;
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
  await renderer.compileAsync(scene, camera); // annars hackar första gången något nytt syns
  discovery.scan(flight.pos);
  warmUp(renderer, [...treeClip.warm, ...[...discovery.loaded.values()].slice(0, 2).map((v) => v.mesh), tours.rival.root, tours.view.bag, tours.view.pool, tours.view.beam], () => painter.draw());
  painter.draw();
  // Låt omslaget stå kvar en stund, det är spelets titelbild
  const wait = 2800 - (performance.now() - bootStart);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  if (touch && !['auto', 'matris'].includes(import.meta.env.VITE_MATNING)) await touch.gate($('loadtext'));
  $('loading').classList.add('hidden');
  $('intro').classList.remove('hidden');
  setTimeout(() => $('intro').classList.add('hidden'), 2600);
  setTimeout(() => showPlace(HOME_NAME, HOME_SUB), 3200);
  started = true;
  if (touch) keepAwake(true);
  last = performance.now();
  requestAnimationFrame(frame);
}

installDebug({
  flight, input, chase, camera, scene, renderer, streamer, origin, particles, wind, env, weather, music, birds, discovery, gameMap, photo, sound, rings, tricks, treeClip, approach, base, guide, tours, settings, award,
  simulate, composer, painter, rebase, goHome, park, crashed: () => crashT > 0, clearCrash: () => { crashT = 0; },
});

if (touch) installPhone({ sound, pause: () => setPaused(true), flush: () => discovery.flush(), playing: () => started && !paused && !photo.active });
if (import.meta.env.VITE_MATNING) import('./debug-tools/matning.js').then((m) => m.installMeter({ flight, renderer, touch, quality, setDpr, painter, streamer, scene, env, dpr: () => dpr, state: () => ({ started, paused }) }));

boot();
