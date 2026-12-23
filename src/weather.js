// Väder: klart, spridda moln, mulet, regn, dimma och sandstorm.
// Skiftar långsamt efter miljön under planet. Påverkar ljus, dimma, vind och termik.
// Molntäcket ligger på 1250 m: flyg upp genom det och kom ut i solen.
import * as THREE from 'three';
import { biomeWeights } from './world/heightfield.js';

export const PRESETS = {
  klart: { name: 'Klart', cover: 0.05, rain: 0, fog: 0, dust: 0, wind: 1 },
  moln: { name: 'Spridda moln', cover: 0.45, rain: 0, fog: 0, dust: 0, wind: 1.1 },
  mulet: { name: 'Mulet', cover: 0.9, rain: 0, fog: 0.25, dust: 0, wind: 1.25 },
  regn: { name: 'Regn', cover: 1, rain: 1, fog: 0.45, dust: 0, wind: 1.45 },
  dimma: { name: 'Dimma', cover: 0.15, rain: 0, fog: 1, dust: 0, wind: 0.45 },
  sandstorm: { name: 'Sandstorm', cover: 0.25, rain: 0, fog: 0, dust: 1, wind: 2.3 },
};
const ORDER = ['klart', 'moln', 'mulet', 'regn', 'dimma', 'sandstorm'];
const ODDS = {
  desert: { klart: 5, moln: 2.5, dimma: 1, sandstorm: 1.5 },
  dunes: { klart: 4.5, moln: 2, sandstorm: 3 },
  steppe: { klart: 4, moln: 3, mulet: 1.5, regn: 1, dimma: 0.5 },
  forest: { klart: 3, moln: 2.5, mulet: 1.5, regn: 2, dimma: 1 },
  mountain: { klart: 3, moln: 3, mulet: 2, regn: 1, dimma: 1 },
};

export const DECK_Y = 1250;

export class Weather {
  constructor(scene, world) {
    this.cur = { ...PRESETS.klart };
    this.target = PRESETS.klart;
    this.key = 'klart';
    this.timer = 240; // första skiftet efter fyra minuter
    this.held = 0;
    this.t = 0;
    this.deck = createDeck();
    world.add(this.deck.mesh);
    this.rain = createRain();
    scene.add(this.rain.mesh);
    this.inCloud = 0;
  }

  // Byt väder för hand (tangent Y)
  cycle() {
    const i = (ORDER.indexOf(this.key) + 1) % ORDER.length;
    this.set(ORDER[i]);
    this.held = 300;
    return PRESETS[this.key].name;
  }

  set(key) { this.key = key; this.target = PRESETS[key]; }

  pickFor(x, z) {
    const w = biomeWeights(x, z, {});
    const odds = {};
    for (const b of ['desert', 'dunes', 'steppe', 'forest', 'mountain']) {
      for (const [k, v] of Object.entries(ODDS[b])) odds[k] = (odds[k] || 0) + v * w[b];
    }
    let total = 0; for (const v of Object.values(odds)) total += v;
    let r = Math.random() * total;
    for (const [k, v] of Object.entries(odds)) { r -= v; if (r <= 0) return k; }
    return 'klart';
  }

  update(dt, focus, camRender, flight, env, wind, palette, origin) {
    this.t += dt;
    this.held = Math.max(0, this.held - dt);
    this.timer -= dt;
    if (this.timer <= 0 && this.held <= 0) {
      this.set(this.pickFor(focus.x, focus.z));
      this.timer = 300 + Math.random() * 240;
    }
    // Mjuk övergång mot målet, ungefär en minut
    const k = Math.min(1, dt / 45);
    for (const p of ['cover', 'rain', 'fog', 'dust', 'wind']) this.cur[p] += (this.target[p] - this.cur[p]) * k;
    const c = this.cur;

    // Är vi under, i eller över molntäcket?
    const camY = camRender.y; // y är samma i värld och render
    const below = 1 - THREE.MathUtils.smoothstep(camY, DECK_Y - 40, DECK_Y + 40);
    const thick = THREE.MathUtils.smoothstep(c.cover, 0.55, 0.95);
    this.inCloud = thick * (1 - THREE.MathUtils.smoothstep(Math.abs(camY - DECK_Y), 25, 70));

    const w = env.state.weather;
    w.dim = thick * below * 0.85 + c.dust * 0.45;
    w.cloudGrey = thick * below;
    w.fogMul = 1 + c.fog * 5 * below + c.dust * 9 + c.rain * 1.6 * below + this.inCloud * 60;
    w.fogTint = w.fogTint || new THREE.Color();
    if (c.dust > 0.05) w.fogTint.set('#c4905e');
    else w.fogTint.copy(palette.cloud).lerp(new THREE.Color('#c8ccd0'), 0.5);
    w.fogTintAmt = Math.max(c.dust * 0.9, c.fog * 0.55 * below, this.inCloud);

    wind.calm = c.wind;
    wind.thermalMul = Math.max(0, 1 - thick * 0.9 - c.rain - c.fog * 0.6);

    this.deck.update(dt, focus, c.cover, palette, env.state.lightDir, wind.base, origin, env.fog);
    this.rain.update(dt, camRender, c.rain * below, flight, wind.base);
  }
}

function createDeck() {
  const geo = new THREE.PlaneGeometry(44000, 44000, 1, 1).rotateX(-Math.PI / 2);
  const uniforms = {
    cover: { value: 0 }, time: { value: 0 }, drift: { value: new THREE.Vector2() },
    top: { value: new THREE.Color('#ffffff') }, bottom: { value: new THREE.Color('#8a9096') },
    origin: { value: new THREE.Vector3() },
    haze: { value: new THREE.Color() }, fogD: { value: 0.00013 },
    light: { value: new THREE.Vector3(0, 1, 0) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    vertexShader: `varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform float cover, time, fogD; uniform vec2 drift; uniform vec3 top, bottom, origin, haze, light;
      varying vec3 vW;
      float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=0.0, s=0.5; for(int i=0;i<5;i++){ a+=s*vn(p); p*=2.03; s*=0.5; } return a; }
      void main(){
        float vDist = length(vW - cameraPosition);
        vec2 p = (vW.xz + origin.xz - drift) / 2200.0;
        float n = fbm(p) * 0.75 + fbm(p * 3.7 + 11.0) * 0.25;
        float th = 1.0 - cover * 1.05;
        float a = smoothstep(th, th + 0.18, n);
        // Långt bort blir molnhavet ett jämnt täcke som smälter in i diset
        float far = smoothstep(4000.0, 16000.0, vDist);
        a = mix(a, smoothstep(0.35, 0.8, cover), far);
        a *= 1.0 - smoothstep(19000.0, 22000.0, vDist);
        bool above = cameraPosition.y > vW.y;
        vec3 c;
        if (above) {
          // Relief: en låtsasnormal ur bruset, belyst av solen
          float e = 0.015;
          float nx = fbm(p + vec2(e, 0.0)) - fbm(p - vec2(e, 0.0));
          float nz = fbm(p + vec2(0.0, e)) - fbm(p - vec2(0.0, e));
          vec3 nrm = normalize(vec3(-nx * 30.0, 1.0, -nz * 30.0));
          float lam = clamp(dot(nrm, normalize(light)), 0.0, 1.0);
          float dens = smoothstep(th, th + 0.45, n);
          float detail = vn(p * 19.0);
          c = top * (0.5 + 0.55 * lam) * (0.72 + 0.38 * dens) * (0.94 + 0.12 * detail);
          c += top * pow(1.0 - nrm.y, 2.0) * 0.4 * (1.0 - lam);
        } else c = bottom * (0.8 + 0.3 * n);
        float f = 1.0 - exp(-pow(vDist * fogD * 0.7, 2.0));
        c = mix(c, haze, f);
        gl_FragColor = vec4(c, a * 0.96);
        #include <vida_finish>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = DECK_Y;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return {
    mesh,
    update(dt, focus, cover, palette, lightDir, wind, origin, fog) {
      uniforms.cover.value = cover;
      uniforms.light.value.copy(lightDir);
      if (fog) { uniforms.haze.value.copy(fog.color); uniforms.fogD.value = fog.density; }
      uniforms.time.value += dt;
      uniforms.drift.value.x += wind.x * dt * 0.8;
      uniforms.drift.value.y += wind.z * dt * 0.8;
      uniforms.origin.value.copy(origin);
      uniforms.top.value.copy(palette.cloud).multiplyScalar(0.6 + 0.4 * Math.max(0, lightDir.y) + 0.2);
      uniforms.bottom.value.setHex(0x8a9096).multiplyScalar(0.25 + palette.sunI / 3.4);
      mesh.visible = cover > 0.03;
      mesh.position.x = Math.round(focus.x / 200) * 200;
      mesh.position.z = Math.round(focus.z / 200) * 200;
    },
  };
}

// Regn som streck runt kameran, lutade efter fartvinden
function createRain() {
  const N = 2600, BOX = 70;
  const offs = new Float32Array(N * 2 * 3), ends = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const x = Math.random() * BOX, y = Math.random() * BOX, z = Math.random() * BOX;
    for (let k = 0; k < 2; k++) { offs.set([x, y, z], (i * 2 + k) * 3); ends[i * 2 + k] = k; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(offs, 3));
  geo.setAttribute('end', new THREE.BufferAttribute(ends, 1));
  const uniforms = { cam: { value: new THREE.Vector3() }, fall: { value: 0 }, streak: { value: new THREE.Vector3(0, -1, 0) }, amount: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute float end; uniform vec3 cam, streak; uniform float fall; varying float vEnd;
      void main(){
        vec3 p = mod(position - vec3(0.0, fall, 0.0) - cam, ${BOX.toFixed(1)}) + cam - ${(BOX / 2).toFixed(1)};
        p += streak * end; vEnd = end;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float amount; varying float vEnd;
      void main(){ gl_FragColor = vec4(0.78, 0.84, 0.92, amount * 0.42 * (0.4 + vEnd * 0.6));
        #include <vida_finish>
      }`,
  });
  const mesh = new THREE.LineSegments(geo, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    update(dt, cam, amount, flight, wind) {
      uniforms.amount.value = amount;
      mesh.visible = amount > 0.02;
      if (!mesh.visible) return;
      uniforms.cam.value.copy(cam);
      uniforms.fall.value = (uniforms.fall.value + dt * 11) % 70;
      // Strecket pekar längs regnets fart relativt planet
      uniforms.streak.value.set(wind.x - flight.vel.x, -11, wind.z - flight.vel.z).multiplyScalar(0.06);
    },
  };
}
