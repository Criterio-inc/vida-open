// Det som står runt hangaren: vindstrut, bränslepump, bord med parasoll, brygga med båt och banans markeringar.
import * as THREE from 'three';
import { COL, mat, paint, strut, hull } from '../plane/parts.js';
import { HOME, fromHome } from '../world/home.js';
import { height, WATER_LEVEL } from '../world/heightfield.js';

const wood = () => mat('#a87a50', 0.85), white = () => mat('#f7efe0', 0.75), red = () => mat('#b8493a', 0.6), steel = () => mat('#7e7a74', 0.45, 0.6);

// Banan sedd ovanifrån: ljus packad sand med mjuka kanter, hjulspår och målade siffror
export function runwayDecal() {
  const L = HOME.half * 2 + 16, B = HOME.width * 2 + 8;
  const tex = paint(2048, 256, (g, w, h) => {
    let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const X = (v) => (v + L / 2) / L * w, Y = (u) => (u + B / 2) / B * h, px = w / L, py = h / B;
    // Ojämn kant: många små penseldrag
    for (let i = 0; i < 1500; i++) {
      const x = X(-HOME.half + rnd() * HOME.half * 2), side = rnd() > 0.5 ? 1 : -1, y = h / 2 + side * (HOME.width * py + (rnd() - 0.6) * 14);
      g.fillStyle = `rgba(233,192,144,${0.15 + rnd() * 0.35})`; g.beginPath(); g.ellipse(x, y, 5 + rnd() * 22, 2 + rnd() * 6, 0, 0, 7); g.fill();
    }
    const gr = g.createLinearGradient(0, 0, 0, h), e = 0.5 - HOME.width / B;
    gr.addColorStop(0, 'rgba(234,194,146,0)'); gr.addColorStop(e - 0.02, 'rgba(234,194,146,0)'); gr.addColorStop(e + 0.05, 'rgba(234,194,146,.96)');
    gr.addColorStop(0.95 - e, 'rgba(234,194,146,.96)'); gr.addColorStop(1.02 - e, 'rgba(234,194,146,0)'); gr.addColorStop(1, 'rgba(234,194,146,0)');
    g.fillStyle = gr; g.fillRect(X(-HOME.half - 3), 0, (HOME.half * 2 + 6) * px, h);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '250,232,200' : '190,150,105'},${rnd() * 0.12})`; g.fillRect(rnd() * w, Y(-HOME.width + 1 + rnd() * (HOME.width * 2 - 2)), 30 + rnd() * 160, 1 + rnd() * 6); }
    // Hjulspår, tydligast där planen sätter ner
    for (const u of [-1.1, 1.1]) for (let i = 0; i < 90; i++) {
      const v = -HOME.half + rnd() * HOME.half * 2, a = 0.05 + 0.16 * Math.exp(-(((Math.abs(v) - 120) / 45) ** 2));
      g.fillStyle = `rgba(120,82,52,${a * rnd()})`; g.fillRect(X(v), Y(u + (rnd() - 0.5) * 1.2), 40 + rnd() * 120, 1.5 + rnd() * 2);
    }
    // Mittstreck, trösklar och bannummer efter kompassriktningen
    g.fillStyle = 'rgba(255,250,238,.88)';
    for (let v = -112; v <= 112; v += 16) g.fillRect(X(v - 3.5), Y(-0.22), 7 * px, 0.44 * py);
    const deg = ((-HOME.heading * 180 / Math.PI) % 360 + 360) % 360, no = Math.round(deg / 10), other = (no + 18) % 36;
    for (const s of [-1, 1]) {
      for (const u of [-8.4, -6, -3.6, 3.6, 6, 8.4]) g.fillRect(X(s * (HOME.half - 8) - 5), Y(u - 0.6), 10 * px, 1.2 * py);
      g.save(); g.translate(X(s * 134), h / 2); g.rotate(s < 0 ? Math.PI / 2 : -Math.PI / 2); g.scale(py, px);
      g.font = '600 8px "Avenir Next", "Helvetica Neue", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(s < 0 ? no : other).padStart(2, '0'), 0, 0.4); g.restore();
    }
  });
  const geo = new THREE.PlaneGeometry(L, B).rotateX(-Math.PI / 2).rotateY(Math.PI / 2); // dukens x-led följer banan framåt
  return decal(geo, tex);
}
export function decal(geo, map, extra = {}) {
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, ...extra }));
  m.position.y = 0.04; m.receiveShadow = true;
  return m;
}
// Grusplanen framför hangaren
export function yardDecal(w, d) {
  const tex = paint(512, 512, (g, W, H) => {
    let s = 23; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 900; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.8, c = Math.cos(a), q = Math.sin(a);
      const x = W / 2 + Math.sign(c) * Math.abs(c) ** 0.6 * r * W * 0.5, y = H / 2 + Math.sign(q) * Math.abs(q) ** 0.6 * r * H * 0.5;
      g.fillStyle = `rgba(${229 + rnd() * 10},${188 + rnd() * 12},${138 + rnd() * 14},${0.12 + rnd() * 0.4})`;
      g.beginPath(); g.ellipse(x, y, 12 + rnd() * 34, 10 + rnd() * 26, rnd() * 3, 0, 7); g.fill();
    }
  });
  return decal(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), tex, { polygonOffsetFactor: -2 });
}

// Vindstruten: vrids och lyfts av vinden
export function windsock() {
  const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 7, 10).translate(0, 3.5, 0), white());
  const tex = paint(320, 8, (c) => { for (let i = 0; i < 5; i++) { c.fillStyle = i % 2 ? '#f7efe0' : '#d2492f'; c.fillRect(i * 64, 0, 64, 8); } });
  const geo = new THREE.CylinderGeometry(0.24, 0.5, 3.6, 18, 10, true).rotateZ(-Math.PI / 2).translate(1.8, 0, 0);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 3.6, 0.5);
  const sock = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }));
  const turn = new THREE.Group(); turn.position.y = 6.75; turn.add(sock);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.03, 6, 20).rotateY(Math.PI / 2), steel()); turn.add(ring);
  g.add(pole, turn);
  for (const m of [pole, sock]) m.castShadow = true;
  const rest = p.array.slice(); let t = 0, lift = 0.5, dir = null;
  return {
    root: g,
    // wx, wz: vinden i basens egna axlar (m/s)
    update(dt, wx, wz) {
      t += dt;
      const v = Math.hypot(wx, wz), want = Math.atan2(-wz, wx), k = Math.min(1, dt * 1.5);
      if (dir === null) dir = want;
      dir += Math.atan2(Math.sin(want - dir), Math.cos(want - dir)) * k;
      lift += (Math.min(1, v / 9) - lift) * k;
      turn.rotation.y = dir + Math.sin(t * 1.7) * 0.06;
      const droop = (1 - lift) * 1.25;
      for (let i = 0; i < p.count; i++) {
        const x = rest[i * 3], a = droop * Math.min(1, x / 1.6), flap = Math.sin(t * 6 - x * 2.4) * 0.07 * x * (0.3 + lift);
        p.setXYZ(i, x * Math.cos(a) + rest[i * 3 + 1] * Math.sin(a), rest[i * 3 + 1] * Math.cos(a) - x * Math.sin(a) + flap, rest[i * 3 + 2] + Math.cos(t * 4 - x * 2) * 0.05 * x);
      }
      p.needsUpdate = true; geo.computeVertexNormals();
    },
  };
}

export function buildProps(b, parent, glow) {
  const add = (g, m, x = 0, y = 0, z = 0, p = parent) => b.add(g, m, x, y, z, p);
  const box = (w, h, d, m, x, y, z, p) => add(new THREE.BoxGeometry(w, h, d), m, x, y + h / 2, z, p);
  const group = (x, y, z, r = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = r; parent.add(g); return g; };

  // Banans kanter: låga vita skyltar, röda i ändarna, och en lampa vid varje
  for (let v = -HOME.half; v <= HOME.half + 1; v += HOME.half / 6) for (const s of [-1, 1]) {
    const x = s * (HOME.width + 1.2), end = Math.abs(v) > HOME.half - 1;
    add(new THREE.CylinderGeometry(0.06, 0.42, 0.55, 4).rotateY(Math.PI / 4).scale(0.6, 1, 1.6), end ? red() : white(), x, 0.27, -v);
    add(new THREE.SphereGeometry(0.11, 10, 8), end ? glow.end : glow.runway, x, 0.62, -v);
  }

  // Bränslepumpen, i samma röda som planet
  const pump = group(-24, 0, 118, 0.9);
  box(2.4, 0.16, 1.5, mat('#cdbfa8', 0.95), 0, 0, 0, pump);
  add(new THREE.CylinderGeometry(0.36, 0.42, 1.7, 24), mat(COL.red, 0.35, 0.15), 0, 1, 0, pump);
  add(new THREE.CylinderGeometry(0.44, 0.44, 0.1, 24), white(), 0, 1.88, 0, pump);
  add(new THREE.CylinderGeometry(0.3, 0.3, 0.5, 24), white(), 0, 2.15, 0, pump);
  add(new THREE.CircleGeometry(0.21, 24), mat('#fffaf0', 0.5), 0, 2.15, 0.31, pump);
  box(0.02, 0.17, 0.02, mat(COL.dark, 0.6), 0.03, 2.15, 0.31, pump);
  add(new THREE.SphereGeometry(0.27, 20, 14), glow.bulb, 0, 2.66, 0, pump);
  add(new THREE.TorusGeometry(0.42, 0.035, 8, 20, Math.PI * 1.15).rotateZ(Math.PI * 0.95), mat(COL.dark, 0.7), 0.5, 1.3, 0.1, pump);
  const drum = (x, z, c, lying) => {
    const g = group(x, lying ? 0.38 : 0, z, x);
    const d = new THREE.Group(); if (lying) d.rotation.z = Math.PI / 2; g.add(d);
    add(new THREE.CylinderGeometry(0.38, 0.38, 1.1, 22), mat(c, 0.5, 0.3), 0, lying ? 0 : 0.55, 0, d);
    for (const y of [0.18, 0.55, 0.92]) add(new THREE.TorusGeometry(0.385, 0.025, 6, 22).rotateX(Math.PI / 2), mat(c, 0.5, 0.3), 0, y - (lying ? 0.55 : 0), 0, d);
  };
  drum(-27.2, 119.4, '#2f5d50'); drum(-28.1, 118.8, '#b8493a'); drum(-27.5, 118.3, '#2f5d50'); drum(-26.4, 121.2, '#c9a35a', true);

  // Bord och parasoll under trädet
  const cafe = group(-27, 0, 131, 0.5), stripes = paint(512, 8, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f7efe0' : '#c4493a'; g.fillRect(i * 64, 0, 64, 8); } });
  add(new THREE.CylinderGeometry(0.04, 0.04, 2.7, 8), wood(), 0, 1.35, 0, cafe);
  add(new THREE.ConeGeometry(1.75, 0.65, 24, 1, true), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.85, side: THREE.DoubleSide }), 0, 2.55, 0, cafe);
  add(new THREE.CylinderGeometry(0.72, 0.72, 0.06, 28), wood(), 0, 0.78, 0, cafe);
  for (const a of [0.6, 2.4, 4.5]) {
    const c = new THREE.Group(); c.position.set(Math.cos(a) * 1.35, 0, Math.sin(a) * 1.35); c.rotation.y = -a + Math.PI / 2; cafe.add(c);
    box(0.5, 0.05, 0.48, wood(), 0, 0.45, 0, c); box(0.5, 0.5, 0.05, wood(), 0, 0.55, 0.23, c);
    for (const sx of [-0.2, 0.2]) for (const sz of [-0.2, 0.2]) box(0.05, 0.46, 0.05, wood(), sx, 0, sz, c);
  }
  add(new THREE.CylinderGeometry(0.05, 0.04, 0.12, 12), white(), 0.25, 0.87, 0.1, cafe); add(new THREE.CylinderGeometry(0.05, 0.04, 0.12, 12), mat(COL.red, 0.5), -0.2, 0.87, -0.2, cafe);

  // Lådor och en stege vid hangaren
  for (const [x, y, z, s, r] of [[-31.5, 0, 83.5, 1, 0.2], [-32.6, 0, 82.6, 0.8, 0.7], [-31.7, 1, 83.4, 0.65, 0.5]]) {
    const g = group(x, y, z, r); box(s, s, s, wood(), 0, 0, 0, g);
    for (const e of [-1, 1]) { box(s + 0.06, 0.1, s + 0.06, mat('#8a5a38', 0.8), 0, e < 0 ? 0 : s - 0.1, 0, g); }
  }

  // Stig med trappsteg och en brygga ner till floden, med en eka
  const w = -(HOME.y - WATER_LEVEL); // vattenytan
  const ground = (u) => { const p = fromHome(u, -118); return height(p.x, p.z) - HOME.y; };
  let from = 18;
  while (ground(from) > w + 1.15) from += 0.25; // här börjar bryggan
  for (let u = 15; u < from; u += 0.95) box(0.7, 0.14, 2, wood(), u, ground(u) - 0.02, 118);
  const len = 42 - from;
  box(len, 0.14, 2.2, wood(), from + len / 2, w + 1.02, 118);
  for (let u = from + 0.5; u < 42; u += 0.9) box(0.05, 0.02, 2.2, mat('#7c5636', 0.9), u, w + 1.16, 118);
  for (const x of [from + 1.5, (from + 43) / 2, 41]) for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.12, 0.12, 5, 10), mat('#8a5a38', 0.85), x, -3.6, 118 + s * 1.05);
  add(new THREE.CylinderGeometry(0.025, 0.025, 2, 6), steel(), 41, -0.6, 116.95); add(new THREE.SphereGeometry(0.16, 12, 8), glow.bulb, 41, 0.45, 116.95);
  const boat = group(37.5, w - 0.12, 120.6, Math.PI / 2 + 0.12);
  add(hull([[-2.1, 0.05, 0.62, 0.25, 2], [-1.2, 0.55, 0.52, -0.02, 2.2], [0.3, 0.78, 0.48, -0.06, 2.4], [1.7, 0.6, 0.52, 0.02, 2.4], [1.9, 0.5, 0.54, 0.1, 2.4]], 40, 26).geo, white(), 0, 0, 0, boat);
  add(hull([[-1.7, 0.1, 0.56, 0.3, 2], [-1, 0.45, 0.56, 0.2, 2.6], [0.3, 0.66, 0.54, 0.2, 2.8], [1.6, 0.5, 0.57, 0.2, 2.8]], 24, 20).geo, mat('#8a5a38', 0.85), 0, 0.012, 0, boat);
  for (const z of [-0.5, 0.8]) box(1.25, 0.06, 0.3, wood(), 0, 0.56, z, boat);
  add(strut([0.2, 0.66, -1], [0.45, 0.66, 1.5], 0.03, 1), wood(), 0, 0, 0, boat);
}

// Lampor på en lina mellan två punkter
export function lightString(b, parent, a, c, sag, n, bulb) {
  const P = (t) => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (c[2] - a[2]) * t];
  for (let i = 0; i < 16; i++) b.add(strut(P(i / 16), P((i + 1) / 16), 0.012, 1), mat(COL.dark, 0.8), 0, 0, 0, parent);
  for (let i = 1; i < n; i++) { const p = P(i / n); b.add(new THREE.SphereGeometry(0.085, 8, 6), bulb, p[0], p[1] - 0.1, p[2], parent); }
}
