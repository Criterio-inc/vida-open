// Hangaren på hemmabasen: välvt plåttak, gräddvita brädväggar, trädörrar och ett kontor med torn.
// Ritas i egna mått med porten mot +Z. Mått i meter.
import * as THREE from 'three';
import { COL, mat, paint, strut } from '../plane/parts.js';

const W = 9, DEPTH = 17, WALL = 3.7, CROWN = 8.1; // halva bredden, djup, vägghöjd, takets topp
const DOOR = 6.9, DOOR_H = 4.9;
const rise = CROWN - WALL, R = (W * W + rise * rise) / (2 * rise), CY = CROWN - R;
const arc = (x, r = R) => CY + Math.sqrt(Math.max(0, r * r - x * x));

const tiled = (t, u, v) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(u, v); return t; };
let seed = 5;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// Stående brädor med lite olika ton och en antydan av slitage nertill
export function boards(base, dark, n = 10) {
  return paint(512, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      const x = i / n * w, b = w / n;
      g.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${rnd() * 0.12})` : `rgba(90,55,30,${rnd() * 0.09})`; g.fillRect(x, 0, b, h);
      for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(90,60,35,${rnd() * 0.07})`; g.fillRect(x + rnd() * b, rnd() * h, 1.5, 40 + rnd() * 200); }
      g.fillStyle = dark; g.fillRect(x, 0, 2.5, h);
    }
  });
}
function roofPaint() {
  return paint(1024, 512, (g, w, h) => {
    g.fillStyle = '#b8493a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '235,150,110' : '95,30,22'},${rnd() * 0.12})`; const y = rnd() * h; g.fillRect(rnd() * w, y, 60 + rnd() * 260, 20 + rnd() * 90); }
    // Korrugeringen, tvärs över valvet
    for (let i = 0; i < 64; i++) {
      const x = i * w / 64, gr = g.createLinearGradient(x, 0, x + w / 64, 0);
      gr.addColorStop(0, 'rgba(60,15,10,.34)'); gr.addColorStop(0.5, 'rgba(255,205,175,.22)'); gr.addColorStop(1, 'rgba(60,15,10,.34)');
      g.fillStyle = gr; g.fillRect(x, 0, w / 64 + 1, h);
    }
    // Plåtskarvar
    g.fillStyle = 'rgba(60,18,12,.35)';
    for (let i = 1; i < 8; i++) g.fillRect(0, i * h / 8, w, 2);
  });
}
function signPaint() {
  return paint(1024, 200, (g, w, h) => {
    g.fillStyle = '#a93a2e'; g.fillRect(0, 0, w, h);
    g.strokeStyle = COL.cream; g.lineWidth = 6; g.strokeRect(16, 16, w - 32, h - 32);
    g.fillStyle = COL.cream; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '500 118px "Avenir Next", "Helvetica Neue", sans-serif';
    [...'VIDVINGE'].forEach((c, i) => g.fillText(c, w * (0.115 + i * 0.11), h * 0.54));
  });
}

// Valvets skal: yta med tjocklek i kanterna räcker, insidan får ett eget foder
function vault(r, z0, z1, over, segs = 36) {
  const a = Math.asin(Math.min(1, (W + over) / r)), pos = [], uv = [], ix = [];
  for (let i = 0; i <= segs; i++) {
    const t = -a + 2 * a * i / segs, x = Math.sin(t) * r, y = CY + Math.cos(t) * r;
    pos.push(x, y, z0, x, y, z1); uv.push(0, i / segs, 1, i / segs);
    if (i < segs) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix); g.computeVertexNormals();
  return g;
}
function gable(door) {
  const s = new THREE.Shape();
  s.moveTo(-W, 0); s.lineTo(-W, WALL);
  for (let i = 1; i < 30; i++) { const x = -W + 2 * W * i / 30; s.lineTo(x, arc(x)); }
  s.lineTo(W, WALL); s.lineTo(W, 0);
  if (door) { s.lineTo(DOOR, 0); s.lineTo(DOOR, DOOR_H); s.lineTo(-DOOR, DOOR_H); s.lineTo(-DOOR, 0); }
  else { const hole = new THREE.Path(); hole.absarc(0, 5.2, 1.5, 0, Math.PI, false); hole.lineTo(1.5, 5.2); s.holes.push(hole); }
  return new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: false, curveSegments: 24 });
}

// glow: material som tänds på kvällen (se base.js)
export function buildHangar(b, parent, glow) {
  const add = (g, m, x = 0, y = 0, z = 0, p = parent) => b.add(g, m, x, y, z, p);
  const box = (w, h, d, m, x, y, z, p) => add(new THREE.BoxGeometry(w, h, d), m, x, y + h / 2, z, p);
  const wall = new THREE.MeshStandardMaterial({ map: tiled(boards('#efe3cd', 'rgba(110,80,55,.5)'), 0.25, 0.25), roughness: 0.85 });
  const wallBox = new THREE.MeshStandardMaterial({ map: tiled(boards('#efe3cd', 'rgba(110,80,55,.5)'), 4, 1), roughness: 0.85 });
  const wood = new THREE.MeshStandardMaterial({ map: tiled(boards('#a06a41', 'rgba(60,32,16,.7)', 7), 1, 1), roughness: 0.75 });
  const roof = new THREE.MeshStandardMaterial({ map: roofPaint(), roughness: 0.6, metalness: 0.15, side: THREE.DoubleSide });
  const trim = mat('#f7efe0', 0.7), beam = mat('#8a5a38', 0.8), slab = mat('#cdbfa8', 0.95), steel = mat('#7e7a74', 0.45, 0.6);

  // Skalet
  add(gable(true), wall, 0, 0, -0.24);
  add(gable(false), wall, 0, 0, -DEPTH);
  for (const s of [-1, 1]) box(0.24, WALL, DEPTH - 0.3, wallBox, s * (W - 0.12), 0, -DEPTH / 2);
  add(vault(R + 0.14, -DEPTH - 0.6, 0.8, 0.55), roof);
  // Takfoten: en gräddvit båge fram och bak
  for (const z of [0.8, -DEPTH - 0.6]) {
    const r = R + 0.12, a = Math.asin((W + 0.55) / r);
    add(new THREE.TorusGeometry(r, 0.13, 8, 48, a * 2).rotateZ(Math.PI / 2 - a), trim, 0, CY, z);
  }
  box(DOOR * 2 + 0.7, 0.32, 0.4, trim, 0, DOOR_H, 0.05);
  for (const s of [-1, 1]) { box(0.32, DOOR_H, 0.4, trim, s * (DOOR + 0.05), 0, 0.05); box(0.34, WALL, 0.34, trim, s * W, 0, 0); }
  // Skylten
  const sign = glow.sign; sign.map = sign.emissiveMap = signPaint();
  box(7.6, 1.5, 0.12, trim, 0, 5.55, 0.06);
  add(new THREE.PlaneGeometry(7.4, 1.32), sign, 0, 6.3, 0.14);
  // Två lampor med böjda armar över skylten
  for (const x of [-2.4, 2.4]) {
    add(new THREE.TorusGeometry(0.38, 0.035, 6, 14, Math.PI).rotateY(-Math.PI / 2), steel, x, 7.05, 0.42);
    add(new THREE.ConeGeometry(0.3, 0.26, 18, 1, true), mat('#a93a2e', 0.5, 0.2, { side: THREE.DoubleSide }), x, 7.0, 0.8);
    add(new THREE.SphereGeometry(0.13, 12, 8), glow.bulb, x, 6.92, 0.8);
  }

  // Dörrarna står öppna, vikta på mitten
  for (const s of [-1, 1]) {
    const hinge = new THREE.Group(); hinge.position.set(s * (DOOR + 0.1), 0, 0.3); hinge.rotation.y = s * 1.15; parent.add(hinge);
    const leaf = (z, x0) => {
      box(3.3, DOOR_H - 0.15, 0.1, wood, s * (x0 + 1.65), 0.08, z, hinge);
      for (const y of [0.12, 2.35, 4.55]) box(3.3, 0.2, 0.06, trim, s * (x0 + 1.65), y, z + 0.08, hinge);
      for (const x of [0.1, 3.2]) box(0.2, DOOR_H - 0.15, 0.06, trim, s * (x0 + x), 0.08, z + 0.08, hinge);
      add(strut([s * (x0 + 0.2), 0.3, z + 0.08], [s * (x0 + 3.1), 2.4, z + 0.08], 0.09, 0.35), trim, 0, 0, 0, hinge);
    };
    leaf(0, 0); leaf(-0.2, 0.12);
  }

  // Insidan: foder som får varmt sken på kvällen, bågar, golv och verkstad
  add(vault(R - 0.1, -DEPTH + 0.3, -0.3, -0.05), glow.lining);
  box(W * 2 - 0.7, WALL + 0.2, 0.05, glow.lining, 0, 0, -DEPTH + 0.4);
  add(new THREE.CircleGeometry(1.45, 24, 0, Math.PI), glow.window, 0, 5.2, -DEPTH + 0.42);
  for (const s of [-1, 1]) box(0.05, WALL, DEPTH - 0.8, glow.lining, s * (W - 0.32), 0, -DEPTH / 2);
  box(W * 2 - 0.5, 0.06, DEPTH + 1.6, slab, 0, 0, -DEPTH / 2 + 0.9);
  for (let i = 0; i < 5; i++) {
    const z = -1.8 - i * 3.35, r = R - 0.3, a = Math.asin((W - 0.4) / r);
    add(new THREE.TorusGeometry(r, 0.11, 6, 30, a * 2).rotateZ(Math.PI / 2 - a), beam, 0, CY, z);
    add(strut([-W + 0.4, WALL + 0.05, z], [W - 0.4, WALL + 0.95, z], 0.05, 1), beam); add(strut([W - 0.4, WALL + 0.05, z], [-W + 0.4, WALL + 0.95, z], 0.05, 1), beam);
  }
  for (const z of [-4.5, -11.5]) {
    add(new THREE.CylinderGeometry(0.02, 0.02, 1.9, 6), steel, 0, 7, z);
    add(new THREE.ConeGeometry(0.62, 0.42, 24, 1, true), mat('#2f5d50', 0.5, 0.2, { side: THREE.DoubleSide }), 0, 6.05, z);
    add(new THREE.SphereGeometry(0.22, 14, 10), glow.bulb, 0, 5.92, z);
  }
  box(8.5, 0.12, 1.1, wood, -1.5, 0.95, -DEPTH + 1.2);
  for (const x of [-5.5, -1.5, 2.5]) box(0.14, 0.95, 0.9, beam, x, 0, -DEPTH + 1.2);
  box(8, 1.6, 0.08, wood, -1.5, 1.5, -DEPTH + 0.52);
  for (let i = 0; i < 14; i++) box(0.09 + rnd() * 0.1, 0.4 + rnd() * 0.6, 0.06, i % 3 ? steel : mat(COL.red, 0.5), -5.1 + i * 0.55, 1.85, -DEPTH + 0.6);
  box(1.3, 1.5, 0.75, mat(COL.red, 0.45, 0.2), 5.2, 0, -DEPTH + 1.2);
  for (let i = 0; i < 4; i++) box(1.1, 0.05, 0.04, trim, 5.2, 0.3 + i * 0.32, -DEPTH + 1.6);
  // En reservpropeller på väggen
  add(new THREE.BoxGeometry(2.6, 0.24, 0.07), wood, 5.2, 3, -DEPTH + 0.5);
  // Hyllor med lådor längs ena väggen
  for (const y of [0.9, 1.9]) box(0.8, 0.08, 6, wood, -W + 0.8, y, -8);
  for (let i = 0; i < 9; i++) box(0.5, 0.35 + rnd() * 0.35, 0.5, i % 2 ? wood : mat('#d8b27a', 0.9), -W + 0.8, i % 2 ? 0.98 : 1.98, -10.6 + i * 0.65);

  office(add, box, { wallBox, wood, trim, beam, steel, glow }, parent);
}

// Kontoret vid sidan, med torn ovanpå
function office(add, box, m, parent) {
  const x = W + 3.1, w = 6, d = 7, z = -4.4, h = 3.1;
  const red = mat('#b8493a', 0.6, 0.1), glass = m.glow.window;
  box(w, h, d, m.wallBox, x, 0, z);
  box(w + 0.7, 0.22, d + 0.9, m.trim, x + 0.1, h, z);
  box(w + 0.5, 0.14, d + 0.7, red, x + 0.1, h + 0.2, z);
  // Dörr, fönster och en veranda med bänk
  const front = z + d / 2;
  box(1.15, 2.25, 0.1, m.wood, x - 1.7, 0.05, front + 0.02); box(1.45, 0.14, 0.14, m.trim, x - 1.7, 2.3, front + 0.04);
  const pane = (px, py, pz, pw, ph, turn = 0) => {
    const g = new THREE.Group(); g.position.set(px, py, pz); g.rotation.y = turn; parent.add(g);
    add(new THREE.PlaneGeometry(pw, ph), glass, 0, 0, 0.03, g);
    for (const s of [-1, 1]) { add(new THREE.BoxGeometry(0.12, ph + 0.22, 0.1), m.trim, s * (pw / 2 + 0.05), 0, 0.03, g); add(new THREE.BoxGeometry(pw + 0.2, 0.12, 0.1), m.trim, 0, s * (ph / 2 + 0.05), 0.03, g); }
    add(new THREE.BoxGeometry(0.06, ph, 0.06), m.trim, 0, 0, 0.05, g);
    add(new THREE.BoxGeometry(pw, 0.06, 0.06), m.trim, 0, 0, 0.05, g);
  };
  pane(x + 1, 1.65, front, 2.1, 1.3);
  for (const pz of [z - 1.6, z + 1.4]) pane(x + w / 2, 1.65, pz, 1.4, 1.2, Math.PI / 2);
  box(w + 0.2, 0.12, 1.9, m.wood, x, 0, front + 0.95);
  box(w + 0.6, 0.12, 2.2, red, x, 2.72, front + 1.05);
  for (const s of [-1, 1]) box(0.14, 2.7, 0.14, m.trim, x + s * (w / 2 - 0.1), 0.05, front + 1.8);
  box(1.9, 0.09, 0.5, m.wood, x + 1.1, 0.5, front + 0.5); box(1.9, 0.5, 0.07, m.wood, x + 1.1, 0.7, front + 0.25);
  for (const s of [-1, 1]) box(0.1, 0.45, 0.45, m.beam, x + 1.1 + s * 0.8, 0.1, front + 0.5);
  // Lampan vid dörren
  add(new THREE.SphereGeometry(0.13, 12, 8), m.glow.bulb, x - 0.75, 2.25, front + 0.16);

  // Tornet: smäckra ben, balkong och glasad hytt
  const tz = z - 0.6, ty = 6.4;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(strut([x + sx * 1.7, h, tz + sz * 1.7], [x + sx * 1.4, ty, tz + sz * 1.4], 0.12, 1), m.beam);
  for (const s of [-1, 1]) {
    add(strut([x - 1.7, h + 0.3, tz + s * 1.6], [x + 1.45, ty - 0.2, tz + s * 1.45], 0.05, 1), m.beam); add(strut([x + 1.7, h + 0.3, tz + s * 1.6], [x - 1.45, ty - 0.2, tz + s * 1.45], 0.05, 1), m.beam);
    add(strut([x + s * 1.6, h + 0.3, tz - 1.7], [x + s * 1.45, ty - 0.2, tz + 1.45], 0.05, 1), m.beam); add(strut([x + s * 1.6, h + 0.3, tz + 1.7], [x + s * 1.45, ty - 0.2, tz - 1.45], 0.05, 1), m.beam);
  }
  box(4.7, 0.16, 4.7, m.wood, x, ty, tz);
  for (const s of [-1, 1]) for (const y of [0.55, 1]) { box(4.6, 0.06, 0.06, m.trim, x, ty + y, tz + s * 2.28); box(0.06, 0.06, 4.6, m.trim, x + s * 2.28, ty + y, tz); }
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { box(0.07, 1, 0.07, m.trim, x - 2.28 + i * 1.14, ty + 0.1, tz + s * 2.28); box(0.07, 1, 0.07, m.trim, x + s * 2.28, ty + 0.1, tz - 2.28 + i * 1.14); }
  box(3, 0.95, 3, m.wallBox, x, ty + 0.16, tz);
  box(2.86, 1.3, 2.86, glass, x, ty + 1.1, tz);
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 0, 1]) if (sx || sz) box(0.12, 1.35, 0.12, m.trim, x + sx * 1.44, ty + 1.1, tz + sz * 1.44);
  box(3.7, 0.14, 3.7, m.trim, x, ty + 2.45, tz);
  add(new THREE.ConeGeometry(2.6, 1.25, 4).rotateY(Math.PI / 4), red, x, ty + 3.2, tz);
  add(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), m.steel, x, ty + 4.2, tz);
}
export const BEACON = [W + 3.1, 11.2, -5]; // fyrens plats överst på tornet
export const LIGHT_ANCHOR = [W + 0.2, 4.6, 0.6]; // där ljusslingan fäster i hangarens hörn

// Kollisionslådor i hangarens egna mått: [x, z, halv bredd, halvt djup, underkant, överkant]
export const HANGAR_BOXES = [
  [-(W - 0.12), -DEPTH / 2, 0.2, DEPTH / 2, 0, WALL], [W - 0.12, -DEPTH / 2, 0.2, DEPTH / 2, 0, WALL],
  [0, -DEPTH + 0.2, W, 0.25, 0, WALL],
  [-(W + DOOR) / 2, -0.1, (W - DOOR) / 2, 0.25, 0, WALL], [(W + DOOR) / 2, -0.1, (W - DOOR) / 2, 0.25, 0, WALL],
  [0, -DEPTH / 2, W, DEPTH / 2 + 0.5, DOOR_H, 5.8], [0, -DEPTH / 2, 6.6, DEPTH / 2 + 0.5, 5.8, 7.0], [0, -DEPTH / 2, 3.6, DEPTH / 2 + 0.5, 7.0, 8.0],
  [-1.5, -DEPTH + 1.2, 4.3, 0.6, 0, 1.1],
  [W + 3.1, -4.4, 3.1, 3.6, 0, 3.45], [W + 3.1, -5, 1.9, 1.9, 3.45, 10.2],
];
