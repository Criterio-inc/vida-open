// Himmel, sol och måne, dimma, vatten och moln, styrt av en dygnscykel.
// Varje tid på dygnet har en egen palett; mellan dem blandas allt mjukt.
import * as THREE from 'three';
import { matt, skyLight, compact } from '../matt.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WATER_LEVEL } from './heightfield.js';
import { STYLE } from '../style.js';

// ---------- Paletter ----------
// h: timme. Färger som hex, intensiteter som tal.
const NIGHT = { sun: '#8fa6d6', sunI: 0.38, hemiSky: '#2c3a5c', hemiGround: '#1c1b26', hemiI: 0.55, zenith: '#070d1f', mid: '#101b38', horizon: '#26355a', haze: '#2f3550', fog: '#1b2438', fogD: 0.00013, exposure: 1.05, windows: 1, stars: 1, cloud: '#46506e', water: '#0b2433', bloom: 0.85, shadow: '#1a2448', light: '#7d8fc4', env: 0.18 };
const K = [
  { h: 0, ...NIGHT },
  { h: 4.6, ...NIGHT, sunI: 0.3, zenith: '#0a1430', mid: '#1b2a52', horizon: '#3a4a74', haze: '#3a3f5e', fog: '#262f4a', stars: 0.9, light: '#8a93c4', env: 0.2 },
  { h: 5.8, sun: '#ff9460', sunI: 1.3, hemiSky: '#8a88b8', hemiGround: '#6a4a48', hemiI: 0.62, zenith: '#2e4c8c', mid: '#b98aa6', horizon: '#ffb07a', haze: '#f0a27c', fog: '#d9a28c', fogD: 0.00016, exposure: 0.95, windows: 0.55, stars: 0.15, cloud: '#ffc0a0', water: '#1f5f6e', bloom: 0.55, shadow: '#4a3060', light: '#ffc6a0', env: 0.32 },
  { h: 8, sun: '#fff0d8', sunI: 2.7, hemiSky: '#b3d0ee', hemiGround: '#c98058', hemiI: 0.8, zenith: '#3f7fc4', mid: '#7fb2df', horizon: '#d7dfdf', haze: '#e9d6bb', fog: '#e2d6c4', fogD: 0.00013, exposure: 0.78, windows: 0, stars: 0, cloud: '#ffffff', water: '#137f7f', bloom: 0.22, shadow: '#3a4a6a', light: '#fff2e0', env: 0.4 },
  { h: 13, sun: '#fff6ea', sunI: 3.1, hemiSky: '#b6d2f0', hemiGround: '#c98058', hemiI: 0.85, zenith: '#2f6fbd', mid: '#78ade0', horizon: '#d3e0e6', haze: '#e3d8c5', fog: '#e4d8c6', fogD: 0.00013, exposure: 0.74, windows: 0, stars: 0, cloud: '#ffffff', water: '#127f80', bloom: 0.2, shadow: '#3a4a6a', light: '#fffaf0', env: 0.42 },
  { h: 16.5, sun: '#ffe4c0', sunI: 2.8, hemiSky: '#bccde6', hemiGround: '#c98058', hemiI: 0.8, zenith: '#3a72bb', mid: '#86b0d8', horizon: '#e4dccb', haze: '#ecd0ac', fog: '#ebd5b8', fogD: 0.00014, exposure: 0.78, windows: 0, stars: 0, cloud: '#fff6ea', water: '#14797c', bloom: 0.25, shadow: '#40406a', light: '#fff0d8', env: 0.4 },
  { h: 18.6, sun: '#ffa65c', sunI: 2.3, hemiSky: '#c6a6a4', hemiGround: '#8a5a40', hemiI: 0.7, zenith: '#46689f', mid: '#d9a491', horizon: '#ffbe84', haze: '#f2a06c', fog: '#e6b08c', fogD: 0.00015, exposure: 0.86, windows: 0.25, stars: 0, cloud: '#ffd2a8', water: '#1a6670', bloom: 0.45, shadow: '#5a3a6a', light: '#ffd0a0', env: 0.36 },
  { h: 19.7, sun: '#ff6e4e', sunI: 0.9, hemiSky: '#6c5c86', hemiGround: '#3c2c34', hemiI: 0.58, zenith: '#202c5c', mid: '#7a5c8c', horizon: '#ec8a6a', haze: '#b46c6c', fog: '#6c5268', fogD: 0.00015, exposure: 0.98, windows: 0.9, stars: 0.35, cloud: '#c88aa0', water: '#16404e', bloom: 0.7, shadow: '#2a2450', light: '#e6a0a8', env: 0.26 },
  { h: 21.2, ...NIGHT },
  { h: 24, ...NIGHT },
];
const COLOR_KEYS = ['sun', 'hemiSky', 'hemiGround', 'zenith', 'mid', 'horizon', 'haze', 'fog', 'cloud', 'water', 'shadow', 'light'];
const NUM_KEYS = ['sunI', 'hemiI', 'fogD', 'exposure', 'windows', 'stars', 'bloom', 'env'];
for (const k of K) for (const c of COLOR_KEYS) k[c] = new THREE.Color(k[c]);

export function paletteAt(hour, out = {}) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < K.length - 2 && K[i + 1].h <= h) i++;
  const a = K[i], b = K[i + 1];
  const t = THREE.MathUtils.smoothstep(h, a.h, b.h);
  for (const c of COLOR_KEYS) (out[c] ||= new THREE.Color()).copy(a[c]).lerp(b[c], t);
  for (const n of NUM_KEYS) out[n] = a[n] + (b[n] - a[n]) * t;
  return out;
}

// Solens riktning: upp i öster vid 06, ner i väster vid 19.6
export function sunDirection(hour, out = new THREE.Vector3()) {
  const day = (hour - 6) / 13.6;
  const elev = Math.sin(Math.PI * day) * THREE.MathUtils.degToRad(60);
  const az = THREE.MathUtils.degToRad(100 + 160 * day);
  return out.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), Math.cos(az) * Math.cos(elev));
}

export function createEnvironment(scene, world, renderer, origin) {
  const pal = paletteAt(8);
  const sunDir = sunDirection(8);
  const moonDir = new THREE.Vector3(-0.4, 0.62, 0.68).normalize();

  const sky = createSky();
  scene.add(sky);

  // Miljöljus: en förberäknad karta per palett, byts när dygnet går
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMaps = K.slice(0, -1).map((k) => {
    const envScene = new THREE.Scene();
    const s = createSky();
    s.scale.setScalar(900);
    const u = s.material.uniforms;
    u.zenith.value.copy(k.zenith); u.mid.value.copy(k.mid); u.horizon.value.copy(k.horizon); u.haze.value.copy(k.haze);
    u.sunDir.value.copy(sunDirection(k.h)); u.sunColor.value.copy(k.sun); u.stars.value = 0;
    envScene.add(s);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(800, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: k.hemiGround }));
    ground.position.y = -5;
    envScene.add(ground);
    return { h: k.h, tex: pmrem.fromScene(envScene, 0, 0.1, 2000).texture };
  });
  scene.environment = envMaps[3].tex;

  scene.fog = new THREE.FogExp2(pal.fog.clone(), pal.fogD);

  const hemi = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, pal.hemiI);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(pal.sun, pal.sunI);
  sun.castShadow = true;
  // Stil b och c: en stor skuggkarta som täcker ravinen, så att klippväggarna kastar skugga
  const R = STYLE.farShadows ? STYLE.shadowRadius : 70;
  sun.shadow.mapSize.setScalar(STYLE.farShadows ? STYLE.shadowSize : 2048);
  const sc = sun.shadow.camera;
  sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 10; sc.far = STYLE.farShadows ? 2400 : 900;
  const SUN_DIST = STYLE.farShadows ? 1100 : 400;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  // Mjuka, ljusa skuggor som på omslaget
  sun.shadow.intensity = STYLE.paint ? 0.55 : 0.8;
  world.add(sun, sun.target);
  // Varmt studsljus från motsatt håll lyfter klippväggarna i skugga
  const bounce = new THREE.DirectionalLight('#ffb58a', 0.7);
  scene.add(bounce);

  const water = createWater(origin);
  world.add(water.mesh);
  const clouds = createClouds();
  world.add(clouds.group);

  const lightDir = new THREE.Vector3();
  const greySky = new THREE.Color();
  const greyFog = new THREE.Color();
  const bounceWarm = new THREE.Color('#ffb58a');
  const state = {
    hour: 7.6,
    speed: 1 / 60, // timmar per sekund: ett dygn på 24 minuter
    palette: pal,
    sunDir, moonDir, lightDir,
    weather: { dim: 0, fogMul: 1, fogTint: null, fogTintAmt: 0, cloudGrey: 0 },
  };

  return {
    state,
    sun,
    sunDir,
    clouds,
    water: water.mesh,
    get fog() { return scene.fog; },
    // focus i världskoordinater, camPos i renderkoordinater
    update(dt, focus, camPos, thermals = [], windVec = null) {
      state.hour = (state.hour + dt * state.speed) % 24;
      const p = paletteAt(state.hour, state.palette);
      const w = state.weather;
      sunDirection(state.hour, sunDir);
      // Måne mitt emot solen, alltid en bit upp när det är natt
      moonDir.set(-sunDir.x, Math.max(0.35, -sunDir.y), -sunDir.z).normalize();
      const day = THREE.MathUtils.smoothstep(sunDir.y, -0.06, 0.08);
      lightDir.copy(sunDir).lerp(moonDir, 1 - day).normalize();

      sun.color.copy(p.sun);
      sun.intensity = p.sunI * (1 - w.dim * 0.8);
      sun.position.copy(focus).addScaledVector(lightDir, SUN_DIST);
      sun.target.position.copy(focus);
      hemi.color.copy(p.hemiSky);
      hemi.groundColor.copy(p.hemiGround);
      // Stil c: mer himmelsljus så att skuggorna blir ljusa och mjuka som på omslaget
      hemi.intensity = p.hemiI * (1 + w.dim * 0.35) * (STYLE.paint ? 1.0 : 1);
      bounce.position.set(-lightDir.x, 0.25, -lightDir.z).multiplyScalar(400);
      // Stil c: starkare varmt motljus som lyfter skuggsidorna
      bounce.intensity = (STYLE.paint ? 1.15 : 0.7) * (p.sunI / 3) * (1 - w.dim);
      bounce.color.copy(p.sun).lerp(bounceWarm, 0.6);

      scene.fog.color.copy(p.fog);
      if (w.fogTint) scene.fog.color.lerp(w.fogTint, w.fogTintAmt);
      greyFog.setHex(0x9aa0a6).multiplyScalar(p.sunI / 3 + 0.2);
      scene.fog.color.lerp(greyFog, w.cloudGrey * 0.5);
      scene.fog.density = p.fogD * w.fogMul;

      const u = sky.material.uniforms;
      u.zenith.value.copy(p.zenith); u.mid.value.copy(p.mid); u.horizon.value.copy(p.horizon); u.haze.value.copy(p.haze);
      // Mulet: himlen blir grå och platt
      greySky.setHex(0x8c949c).multiplyScalar(0.25 + p.sunI / 3.2);
      for (const k of ['zenith', 'mid', 'horizon']) u[k].value.lerp(greySky, w.cloudGrey * 0.8);
      u.haze.value.lerp(scene.fog.color, Math.min(1, (w.fogMul - 1) * 0.3 + w.fogTintAmt));
      u.sunDir.value.copy(sunDir); u.moonDir.value.copy(moonDir);
      u.sunColor.value.copy(p.sun);
      u.stars.value = p.stars * (1 - w.cloudGrey);
      u.time.value += dt;
      u.sunVis.value = 1 - w.cloudGrey * 0.85;
      sky.position.copy(camPos);

      // Byt miljökarta till närmaste palett
      let best = envMaps[0], bd = 99;
      for (const e of envMaps) { const d = Math.min(Math.abs(e.h - state.hour), 24 - Math.abs(e.h - state.hour)); if (d < bd) { bd = d; best = e; } }
      scene.environment = best.tex;
      scene.environmentIntensity = p.env;
      skyLight.up.value.copy(p.mid).lerp(p.zenith, 0.35).multiplyScalar(p.env * Math.PI);
      skyLight.down.value.copy(p.hemiGround).multiplyScalar(p.env * Math.PI);

      water.update(dt, focus, p.water);
      clouds.update(dt, focus, thermals, windVec, p.cloud, w.cloudGrey);
    },
  };
}

function createWater(origin) {
  const geo = new THREE.PlaneGeometry(14000, 14000, 1, 1).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: '#137f7f', roughness: 0.22, metalness: 0.05, transparent: true, opacity: 0.8, envMapIntensity: 0.6,
  });
  const time = { value: 0 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.uniforms.uOrigin = origin;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform float uTime;\nuniform vec3 uOrigin;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
vec2 p = vWPos.xz + uOrigin.xz;
float t = uTime;
vec3 wn = vec3(
  sin(p.x*0.21 + t*1.1)*0.5 + sin(p.x*0.6 - p.y*0.4 + t*1.6)*0.3,
  9.0,
  cos(p.y*0.19 + t*0.9)*0.5 + cos(p.y*0.7 + p.x*0.35 - t*1.3)*0.3);
normal = normalize((viewMatrix * vec4(normalize(wn), 0.0)).xyz);`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_LEVEL;
  mesh.receiveShadow = true;
  return {
    mesh,
    update(dt, focus, color) {
      time.value += dt;
      mat.color.copy(color);
      mesh.position.x = Math.round(focus.x / 100) * 100;
      mesh.position.z = Math.round(focus.z / 100) * 100;
    },
  };
}

function createClouds() {
  const group = new THREE.Group();
  const mat = matt({
    color: '#ffffff', roughness: 1, emissive: '#d9e4ee', emissiveIntensity: 0.35, fog: true, flatShading: STYLE.light,
  });
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const geos = [];
  for (let k = 0; k < 6; k++) {
    const parts = [];
    const n = 5 + Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) {
      const r = 14 + rnd() * 18;
      const g = new THREE.IcosahedronGeometry(r, STYLE.light ? 1 : 2);
      g.scale(1, 0.62, 1);
      g.translate((i - n / 2) * 18 + rnd() * 10, rnd() * 8, (rnd() - 0.5) * 26);
      parts.push(g);
    }
    const merged = mergeGeometries(parts);
    const pos = merged.attributes.position;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) < -3) pos.setY(i, -3);
    merged.computeVertexNormals();
    geos.push(compact(merged, true));
  }
  // Alla moln av samma form ritas på en gång
  const pools = geos.map((g) => { const m = new THREE.InstancedMesh(g, mat, 96); m.frustumCulled = false; m.count = 0; group.add(m); return m; });
  const cloud = (k) => { const o = new THREE.Object3D(); o.pool = pools[k % pools.length]; return o; };
  function arrange(focus) {
    group.position.set(Math.round(focus.x), 0, Math.round(focus.z));
    for (const p of pools) p.count = 0;
    const put = (o) => {
      if (!o.visible || o.pool.count === 96) return;
      o.position.sub(group.position); o.updateMatrix(); o.position.add(group.position);
      o.pool.setMatrixAt(o.pool.count++, o.matrix);
    };
    items.forEach(put); capped.forEach(put);
    for (const p of pools) p.instanceMatrix.needsUpdate = true;
  }
  const span = 9000;
  const items = [];
  for (let i = 0; i < 28; i++) {
    const mesh = cloud(i);
    const s = 1 + rnd() * 2.2;
    mesh.scale.set(s, s * (0.8 + rnd() * 0.4), s);
    mesh.position.set((rnd() - 0.5) * span, 1150 + rnd() * 450, (rnd() - 0.5) * span);
    mesh.rotation.y = rnd() * 6.28;
    items.push(mesh);
  }
  const capped = new Map();
  const hashStr = (str) => { let h = 7; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return Math.abs(h); };
  const drift = new THREE.Vector3();
  const grey = new THREE.Color(0x8a9096);
  return {
    group,
    update(dt, focus, thermals, windVec, tint, cloudGrey) {
      mat.color.copy(tint).lerp(grey, cloudGrey * 0.6);
      group.visible = cloudGrey < 0.6;
      mat.emissive.copy(tint).multiplyScalar(0.85);
      if (windVec) drift.copy(windVec).multiplyScalar(0.8);
      for (const m of items) {
        m.position.addScaledVector(drift, dt);
        const dx = m.position.x - focus.x, dz = m.position.z - focus.z;
        if (dx > span / 2) m.position.x -= span; else if (dx < -span / 2) m.position.x += span;
        if (dz > span / 2) m.position.z -= span; else if (dz < -span / 2) m.position.z += span;
      }
      const seen = new Set();
      for (const th of thermals) {
        if (Math.abs(th.capX - focus.x) > 6500 || Math.abs(th.capZ - focus.z) > 6500) continue;
        seen.add(th.id);
        let m = capped.get(th.id);
        if (!m) {
          const h = hashStr(th.id);
          m = cloud(h);
          m.rotation.y = (h % 628) / 100;
          m.userData.size = 0.9 + (h % 100) / 60;
          capped.set(th.id, m);
        }
        const grow = THREE.MathUtils.smoothstep(th.life, 0.08, 0.35) * (1 - THREE.MathUtils.smoothstep(th.life, 0.8, 0.98));
        const s = m.userData.size * (0.5 + th.w / 7) * (0.7 + th.r / 400) * grow;
        m.visible = s > 0.05;
        m.scale.set(s * 1.1, s * 0.85, s * 1.1);
        m.position.set(th.capX, th.ground + th.top + 25, th.capZ);
      }
      for (const id of capped.keys()) if (!seen.has(id)) capped.delete(id);
      arrange(focus);
    },
  };
}

function createSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      moonDir: { value: new THREE.Vector3(0, 1, 0) },
      sunColor: { value: new THREE.Color('#fff0d8') },
      zenith: { value: new THREE.Color('#3f7fc4') },
      mid: { value: new THREE.Color('#7fb2df') },
      horizon: { value: new THREE.Color('#d7dfdf') },
      haze: { value: new THREE.Color('#e9d6bb') },
      stars: { value: 0 },
      sunVis: { value: 1 },
      time: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position);
      vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      uniform vec3 sunDir, moonDir, sunColor, zenith, mid, horizon, haze; uniform float stars, sunVis, time;
      varying vec3 vDir;
      float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 c = mix(horizon, mid, smoothstep(0.0, 0.2, h));
        c = mix(c, zenith, smoothstep(0.15, 0.8, h));
        c = mix(c, haze, smoothstep(0.06, -0.04, h));
        vec3 sd = normalize(sunDir);
        // Glöd längs horisonten åt solens håll när den står lågt
        float low = 1.0 - smoothstep(0.0, 0.35, abs(sd.y));
        float toward = pow(max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), normalize(vec3(sd.x, 0.0, sd.z) + 1e-5)), 0.0), 3.0);
        c += sunColor * low * toward * smoothstep(0.45, 0.0, h) * 0.35 * sunVis;
        float s = max(dot(d, sd), 0.0);
        float above = smoothstep(-0.05, 0.02, sd.y);
        c += sunColor * (pow(s, 900.0) * 7.0 + pow(s, 28.0) * 0.28 + pow(s, 5.0) * 0.08) * above * sunVis;
        // Stjärnor och ett svagt vintergateband
        if (stars > 0.0 && h > 0.0) {
          vec3 p = d * 260.0;
          vec3 id = floor(p);
          float r = hash(id);
          float st = smoothstep(0.9972, 1.0, r) * smoothstep(0.42, 0.0, length(fract(p) - 0.5));
          st *= 0.65 + 0.35 * sin(time * (2.0 + r * 5.0) + r * 40.0);
          c += vec3(0.95, 0.96, 1.0) * st * stars * 2.2 * smoothstep(0.0, 0.25, h);
          float band = exp(-pow(dot(d, normalize(vec3(0.3, 0.5, -0.8))) * 3.5, 2.0));
          c += vec3(0.1, 0.11, 0.17) * band * stars * smoothstep(0.0, 0.3, h) * (0.75 + 0.25 * sin(d.x * 23.0 + d.z * 17.0) * sin(d.y * 31.0 - d.x * 11.0));
        }
        // Månen
        float m = max(dot(d, normalize(moonDir)), 0.0);
        c += vec3(0.85, 0.88, 0.95) * (smoothstep(0.99955, 0.9997, m) * 1.6 + pow(m, 60.0) * 0.12) * stars * sunVis;
        gl_FragColor = vec4(c, 1.0);
        #include <vida_finish>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  m.scale.setScalar(30000);
  m.frustumCulled = false;
  m.renderOrder = -1;
  return m;
}
