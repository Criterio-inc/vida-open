// Vingspetsvirvlar, damm, vattenstänk och efterbehandling (fartoskärpa).
import * as THREE from 'three';
import { MOBILE } from './style.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export class Trail {
  constructor(scene, len = 110) {
    this.len = len;
    this.pts = [];
    const n = len * 2;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 4);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    const idx = [];
    for (let i = 0; i < len - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  push(p, side, alpha) {
    this.pts.unshift({ p: p.clone(), s: side.clone(), a: alpha });
    if (this.pts.length > this.len) this.pts.pop();
    for (let i = 0; i < this.len; i++) {
      const it = this.pts[Math.min(i, this.pts.length - 1)];
      const fade = i < this.pts.length ? (1 - i / this.len) : 0;
      const w = 0.07 + i * 0.0025;
      for (let k = 0; k < 2; k++) {
        const j = (i * 2 + k);
        const sgn = k ? 1 : -1;
        this.pos[j * 3] = it.p.x + it.s.x * w * sgn;
        this.pos[j * 3 + 1] = it.p.y + it.s.y * w * sgn;
        this.pos[j * 3 + 2] = it.p.z + it.s.z * w * sgn;
        this.col[j * 4] = 1; this.col[j * 4 + 1] = 1; this.col[j * 4 + 2] = 1;
        this.col[j * 4 + 3] = it.a * fade * fade * (i === 0 ? 0 : 1);
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }

  clear() { this.pts.length = 0; }
}

function softTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Particles {
  constructor(scene, max = 1600) {
    this.max = max;
    this.items = [];
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: softTexture() }, scale: { value: 600 } },
      vertexShader: `
        attribute float size; attribute vec4 color; varying vec4 vC;
        uniform float scale;
        void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        uniform sampler2D map; varying vec4 vC;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC.rgb, vC.a * t.a);
          #include <vida_finish>
        }`,
      transparent: true, depthWrite: false,
    });
    this.mat = mat;
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(p, v, { life = 1.6, size = 3, grow = 6, color = '#e8c9a0', alpha = 0.5, drag = 1.8, gravity = 0 } = {}) {
    if (this.items.length >= this.max) this.items.shift();
    this.items.push({ p: p.clone(), v: v.clone(), age: 0, life, size, grow, c: new THREE.Color(color), alpha, drag, gravity });
  }

  // pxPerUnit: pixlar per meter på en meters avstånd (bufferthöjd / (2·tan(fov/2)))
  update(dt, pxPerUnit) {
    this.mat.uniforms.scale.value = pxPerUnit;
    let n = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      if (it.age > it.life) { this.items.splice(i, 1); continue; }
    }
    for (const it of this.items) {
      it.v.multiplyScalar(Math.exp(-dt * it.drag));
      it.v.y -= dt * (it.gravity ?? 0);
      it.p.addScaledVector(it.v, dt);
      const t = it.age / it.life;
      this.pos[n * 3] = it.p.x; this.pos[n * 3 + 1] = it.p.y; this.pos[n * 3 + 2] = it.p.z;
      this.col[n * 4] = it.c.r; this.col[n * 4 + 1] = it.c.g; this.col[n * 4 + 2] = it.c.b;
      this.col[n * 4 + 3] = it.alpha * Math.min(1, t * 6) * Math.pow(1 - t, 1.3);
      this.size[n] = it.size + it.grow * t;
      n++;
    }
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
  }
}

// Radiell oskärpa mot kanterna som växer med farten, plus mjuk vinjett.
export function speedBlurPass() {
  return new ShaderPass({
    uniforms: { tDiffuse: { value: null }, strength: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float strength; varying vec2 vUv;
      void main(){
        vec2 d = vUv - vec2(0.5, 0.52);
        float r = length(d);
        float k = strength * smoothstep(0.12, 0.75, r);
        vec4 c = vec4(0.0);
        for (int i = 0; i < 10; i++) {
          float s = 1.0 - k * float(i) / 9.0 * 0.09;
          c += texture2D(tDiffuse, vec2(0.5,0.52) + d * s);
        }
        c /= 10.0;
        gl_FragColor = c;
      }`,
  });
}

// Sista passet i bildskärmens färgrymd: delad toning (skuggor och högdagrar),
// lätt mättnad, vinjett och filmkorn. Det är här bilden får sin stämning.
export function gradePass() {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      time: { value: 0 },
      shadowTint: { value: new THREE.Color('#3a4a6a') },
      lightTint: { value: new THREE.Color('#fff2e0') },
      tintAmt: { value: 0.12 },
      grain: { value: MOBILE ? 0 : 0.035 },
      vignette: { value: 0.3 },
      sat: { value: 1.06 },
      lift: { value: 0 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float time, tintAmt, grain, vignette, sat, lift;
      uniform vec3 shadowTint, lightTint; varying vec2 vUv;
      float rand(vec2 co){ return fract(sin(dot(co, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(vec3(l), c, sat);
        // Skuggor drar mot en kall ton, högdagrar mot dagens ljus
        c = mix(c, c * shadowTint * 2.2, tintAmt * (1.0 - smoothstep(0.0, 0.55, l)));
        c = mix(c, c * lightTint * 1.15, tintAmt * smoothstep(0.45, 1.0, l));
        vec2 d = vUv - vec2(0.5, 0.52);
        c *= 1.0 - smoothstep(0.42, 1.0, length(d * vec2(1.1, 1.0))) * vignette;
        c = c * (1.0 - lift) + lift;
        c += (rand(vUv * 913.0 + fract(time * 7.13)) - 0.5) * grain;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}
