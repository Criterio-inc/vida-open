// Byggstenar för planen: formade kroppar, vingar med profil, stag, hjul,
// propeller, stjärnmotor och pilot. Målningen ritas på en duk i minnet.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STYLE } from '../style.js';
import { compact } from '../matt.js';

export const COL = { cream: '#f4ecdf', red: '#c4302a', dark: '#2b2a2c', glass: '#35505f', leather: '#6b4128', brass: '#b98a45' };

// Samma färg ger samma material, så att delarna går att slå ihop
const mats = new Map();
export function mat(color, roughness = 0.45, metalness = 0.05, extra = {}) {
  const key = JSON.stringify([color, roughness, metalness, extra]);
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }));
  return mats.get(key);
}

export function paint(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Vänder trianglarna utåt om volymen blev negativ
function outward(geo) {
  const p = geo.attributes.position, ix = geo.index.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i < ix.length; i += 3) {
    a.fromBufferAttribute(p, ix[i]); b.fromBufferAttribute(p, ix[i + 1]); c.fromBufferAttribute(p, ix[i + 2]);
    v += a.dot(b.cross(c));
  }
  if (v < 0) for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
  geo.computeVertexNormals();
  return geo;
}

// Kropp ur tvärsnitt [z, halv bredd, överkant, underkant, kantighet].
// Ger geometrin och en målarhjälp som räknar om (z, y) till dukens koordinater.
export function hull(keys, rings = 72, seg = 40) {
  const z0 = keys[0][0], z1 = keys[keys.length - 1][0];
  const at = (z) => {
    let i = 0;
    while (i < keys.length - 2 && z > keys[i + 1][0]) i++;
    const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(keys.length - 1, i + 2)];
    const h = k2[0] - k1[0], t = THREE.MathUtils.clamp((z - k1[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
    return [1, 2, 3, 4].map((j) => {
      const d1 = (k2[j] - k1[j]) / h;
      const s0 = k1 === k0 ? d1 : (k1[j] - k0[j]) / (k1[0] - k0[0]);
      const s2 = k3 === k2 ? d1 : (k3[j] - k2[j]) / (k3[0] - k2[0]);
      // Lutning som aldrig skjuter över nyckelmåtten
      const m1 = s0 * d1 <= 0 ? 0 : 2 * s0 * d1 / (s0 + d1);
      const m2 = s2 * d1 <= 0 ? 0 : 2 * s2 * d1 / (s2 + d1);
      return (2 * t3 - 3 * t2 + 1) * k1[j] + (t3 - 2 * t2 + t) * h * m1 + (-2 * t3 + 3 * t2) * k2[j] + (t3 - t2) * h * m2;
    });
  };
  const pos = [], uv = [], ix = [];
  const pw = (v, n) => Math.sign(v) * Math.abs(v) ** (2 / n);
  for (let r = 0; r <= rings; r++) {
    const z = z0 + (z1 - z0) * r / rings, [w, top, bot, n] = at(z);
    for (let s = 0; s <= seg; s++) {
      const a = s / seg * Math.PI * 2; // 0 = undersidan, halva varvet = ryggen
      pos.push(pw(Math.sin(a), n) * w, (top + bot) / 2 - pw(Math.cos(a), n) * (top - bot) / 2, z);
      uv.push(r / rings, s / seg);
      if (r < rings && s < seg) { const i = r * (seg + 1) + s, j = i + seg + 1; ix.push(i, j, i + 1, i + 1, j, j + 1); }
    }
  }
  for (const [r, z] of [[0, z0], [rings, z1]]) {
    const [, top, bot] = at(z), c = pos.length / 3, i0 = r * (seg + 1);
    pos.push(0, (top + bot) / 2, z); uv.push(r / rings, 0.5);
    for (let s = 0; s < seg; s++) r ? ix.push(i0 + s, c, i0 + s + 1) : ix.push(i0 + s, i0 + s + 1, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(ix);
  outward(geo);

  // Andel av varvet från undersidan upp till höjden y
  const turn = (z, y) => {
    const [, top, bot, n] = at(z);
    const k = THREE.MathUtils.clamp((y - (top + bot) / 2) / ((top - bot) / 2), -1, 1);
    return Math.acos(-Math.sign(k) * Math.abs(k) ** (n / 2)) / (Math.PI * 2);
  };
  // Fyller mellan två höjder (tal eller funktion av z) på båda sidor. hi = null går över ryggen.
  const fill = (g, color, za, zb, lo, hi = null) => {
    const { width: W, height: H } = g.canvas, X = (z) => (z - z0) / (z1 - z0) * W;
    const f = (v, z) => (typeof v === 'function' ? v(z) : v), N = 24;
    g.fillStyle = color;
    for (const side of [0, 1]) {
      const Y = (z, y) => { const t = y === null ? 0.5 : turn(z, y); return (side ? 1 - t : t) * H; };
      g.beginPath();
      for (let i = 0; i <= N; i++) { const z = za + (zb - za) * i / N; g.lineTo(X(z), Y(z, f(lo, z))); }
      for (let i = N; i >= 0; i--) { const z = za + (zb - za) * i / N; g.lineTo(X(z), Y(z, f(hi, z))); }
      g.closePath(); g.fill();
    }
  };
  // Tunn skarv runt hela kroppen
  const seam = (g, z, color = 'rgba(60,45,35,.35)', px = 2) => { g.fillStyle = color; g.fillRect((z - z0) / (z1 - z0) * g.canvas.width - px / 2, 0, px, g.canvas.height); };
  return { geo, at, fill, seam };
}

const HINGE = 0.76; // rodrens gångjärn, andel av kordan från framkanten

// Vinge med riktig profil och rundade spetsar. uv.x går längs spännvidden, uv.y från bakkant till framkant.
// half: bara ena halvan (fenan byggs så och reses upp).
// flap: [från, till] längs spännvidden där bakkanten skärs loss som roder. På en hel vinge blir det ett på var sida.
// Ger { geo, wall, flaps: [{ geo, wall, hinge, axis, side }] }, där wall är de mörka ytorna i springan.
export function wing({ span, chord, tip = 1, sweep = 0, thick = 0.12, dihedral = 0, round = 0.86, half = false, sections = 48, flap = null }) {
  const n = 12, pos = [], uv = [], ix = [];
  const prof = (t) => 5 * thick * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1036 * t ** 4);
  // Rodrens gränser i s, där s går från -1 till 1 (0 till 1 på en halva)
  const spans = !flap ? [] : half ? [[flap[0], flap[1]]] : [[flap[0] * 2 - 1, flap[1] * 2 - 1], [1 - flap[1] * 2, 1 - flap[0] * 2]];
  const edges = spans.flat();
  // Tätare mellan snitten ute i spetsarna så att rundningen blir jämn
  const ss = [];
  for (let i = 0; i <= sections; i++) {
    const s = half ? Math.sin(i / sections * Math.PI / 2) : Math.sin((i / sections - 0.5) * Math.PI);
    if (!edges.some((e) => Math.abs(e - s) < 0.006)) ss.push(s);
  }
  ss.push(...edges); ss.sort((a, b) => a - b);
  // Profilen bak–fram–bak: ovansidan först, sedan undersidan
  const ts = [HINGE];
  for (let j = 0; j <= n; j++) { const t = (1 - Math.cos(j / n * Math.PI)) / 2; if (Math.abs(t - HINGE) > 0.02) ts.push(t); }
  ts.sort((a, b) => a - b);
  const loop = [...ts.slice(1).reverse().map((t) => [t, 1]), ...ts.map((t) => [t, -1])], ring = loop.length;
  for (const s of ss) {
    const a = Math.abs(s);
    let c = chord * (1 + (tip - 1) * a), le = -c * 0.4 + sweep * a;
    if (a > round) { const k = Math.sqrt(Math.max(0, 1 - ((a - round) / (1 - round)) ** 2)), c2 = c * Math.max(0.03, k); le += (c - c2) * 0.45; c = c2; }
    for (const [t, side] of loop) {
      pos.push(s * span / 2, prof(t) * c * (side > 0 ? 1.15 : -0.7) + a * dihedral, le + t * c);
      uv.push(half ? a : (s + 1) / 2, 1 - t);
    }
  }
  const main = [], cut = spans.map(() => []);
  for (let i = 0; i < ss.length - 1; i++) {
    const mid = (ss[i] + ss[i + 1]) / 2, f = spans.findIndex(([a, b]) => mid > a && mid < b);
    for (let j = 0; j < ring - 1; j++) {
      const k = i * ring + j, quad = [k, k + ring, k + 1, k + 1, k + ring, k + ring + 1];
      ix.push(...quad);
      (f >= 0 && loop[j][0] >= HINGE && loop[j + 1][0] >= HINGE ? cut[f] : main).push(...quad);
    }
  }
  const whole = new THREE.BufferGeometry();
  whole.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  whole.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (half) for (let j = 0; j < ring - 2; j++) { ix.push(0, j + 1, j + 2); main.push(0, j + 1, j + 2); } // stängd rot
  whole.setIndex(ix.slice());
  outward(whole); // normalerna räknas på hel vinge, så att roderskarven inte syns i ljuset
  const flipped = whole.index.array[1] !== ix[1];
  const part = (list) => {
    const g = whole.clone(), l = list.slice();
    if (flipped) for (let i = 0; i < l.length; i += 3) { const t = l[i]; l[i] = l[i + 1]; l[i + 1] = t; }
    return g.setIndex(l);
  };
  const at = (i, j) => pos.slice((i * ring + j) * 3, (i * ring + j) * 3 + 3);
  const jt = loop.findIndex(([t, side]) => t === HINGE && side > 0), jb = loop.findIndex(([t, side]) => t === HINGE && side < 0);
  // Springans ytor: balken längs gångjärnet och gavlarna i var ände
  const wallGeo = (i0, i1) => {
    const p = [], tri = (...v) => v.forEach((q) => p.push(...q));
    for (let i = i0; i < i1; i++) { tri(at(i, jt), at(i + 1, jt), at(i, jb)); tri(at(i, jb), at(i + 1, jt), at(i + 1, jb)); }
    for (const i of [i0, i1]) {
      const edge = [...Array(jt + 1).keys()].reverse().concat([...Array(ring - jb).keys()].map((q) => ring - 1 - q)).map((j) => at(i, j));
      for (let k = 1; k < edge.length - 1; k++) tri(edge[0], edge[k], edge[k + 1]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    return g;
  };
  const flaps = spans.map(([a, b], f) => {
    const i0 = ss.indexOf(a), i1 = ss.indexOf(b), mid = (i) => new THREE.Vector3(...at(i, jt)).add(new THREE.Vector3(...at(i, jb))).multiplyScalar(0.5);
    const hinge = mid(i0), axis = mid(i1).sub(hinge).normalize(), o = [-hinge.x, -hinge.y, -hinge.z];
    return { geo: part(cut[f]).translate(...o), gap: wallGeo(i0, i1), wall: wallGeo(i0, i1).translate(...o), hinge, axis, side: Math.sign(a + b) };
  });
  return { geo: part(main), flaps };
}

// Vingens målning: duk med spryglar, röda spetsar, roderlinjer och lite slitage
export function wingPaint({ base = COL.cream, tip = COL.red, tipAt = 0.09, stripe = 0, ribs = 26, rib = 0.1, flap = [0.09, 0.36], half = false, wear = 0 }) {
  return paint(2048, 256, (g, W, H) => {
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    const ends = half ? [1] : [0, 1];
    for (const e of ends) {
      const x = (u) => (e ? 1 - u : u) * W, box = (u0, u1, c) => { g.fillStyle = c; g.fillRect(Math.min(x(u0), x(u1)), 0, Math.abs(x(u1) - x(u0)), H); };
      box(0, tipAt, tip);
      if (stripe) box(tipAt + stripe * 0.7, tipAt + stripe * 1.5, tip);
    }
    for (let i = 1; i < ribs; i++) {
      const x = i / ribs * W, gr = g.createLinearGradient(x - 14, 0, x + 14, 0);
      gr.addColorStop(0, 'rgba(70,45,25,0)'); gr.addColorStop(0.42, `rgba(70,45,25,${rib})`); gr.addColorStop(0.5, `rgba(255,250,235,${rib * 1.6})`); gr.addColorStop(0.58, `rgba(70,45,25,${rib})`); gr.addColorStop(1, 'rgba(70,45,25,0)');
      g.fillStyle = gr; g.fillRect(x - 14, 0, 28, H);
    }
    g.fillStyle = 'rgba(50,35,28,.5)';
    const yf = H * HINGE; // framkanten ligger överst på duken
    for (const e of ends) {
      const a = (e ? 1 - flap[1] : flap[0]) * W, b = (e ? 1 - flap[0] : flap[1]) * W;
      g.fillRect(a, yf, b - a, 4); g.fillRect(a - 1, yf, 4, H - yf); g.fillRect(b - 1, yf, 4, H - yf);
    }
    if (wear) {
      let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 260 * wear; i++) { g.fillStyle = `rgba(120,85,55,${0.08 + rnd() * 0.2})`; g.fillRect(rnd() * W, rnd() * rnd() * 34, 4 + rnd() * 22, 1 + rnd() * 5); }
    }
  });
}

const UP = new THREE.Vector3(0, 1, 0);
// Droppformat stag mellan två punkter
export function strut(a, b, r = 0.05, flat = 2.2) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
  const g = new THREE.CylinderGeometry(r, r, d.length(), 10);
  g.scale(1, 1, flat);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
  return g.applyQuaternion(q).translate(...va.add(vb).multiplyScalar(0.5).toArray());
}

export class Builder {
  constructor() {
    this.root = new THREE.Group();
    this.body = new THREE.Group(); // lutas bakåt på marken för plan med sporrhjul
    this.root.add(this.body);
    this.t = 0; this.tilt = 0;
    this.rudders = { aileron: [], elevator: [], rudder: [] };
    this.moving = new Set();
  }
  add(geo, material, x = 0, y = 0, z = 0, parent = this.body) {
    const m = new THREE.Mesh(geo, material);
    m.name = 'plan';
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  // Vinge med roder. upright reser den till en fena, sort säger vilket reglage som styr.
  surface(sort, w, material, x, y, z, upright = false) {
    const g = new THREE.Group(), gapMat = mat('#4a231c', 0.9, 0, { side: THREE.DoubleSide });
    g.position.set(x, y, z);
    if (upright) g.rotation.z = Math.PI / 2;
    this.body.add(g);
    this.add(w.geo, material, 0, 0, 0, g);
    for (const f of w.flaps) {
      this.add(f.gap, gapMat, 0, 0, 0, g);
      const r = new THREE.Group(); r.position.copy(f.hinge); g.add(r);
      const flap = this.add(f.geo, material, 0, 0, 0, r);
      if (STYLE.light) flap.castShadow = false; else this.add(f.wall, gapMat, 0, 0, 0, r);
      this.moving.add(r);
      this.rudders[sort].push({ obj: r, axis: f.axis, side: f.side });
    }
  }
  // Slår ihop allt som sitter fast och har samma material, så att telefonen slipper hundratals små delar
  merge(parent) {
    parent.updateMatrixWorld(true);
    const inv = parent.matrixWorld.clone().invert(), groups = new Map(), old = [];
    // Telefonen: enfärgade delar får färgen i punkterna och blir ett enda föremål per sort
    const shared = new Map();
    const pick = (m) => {
      if (!STYLE.light || m.map || m.transparent || m.vertexColors || m.emissive.getHex() || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return m;
      const k = `${m.side} ${m.metalness > 0.3} ${m.flatShading}`;
      if (!shared.has(k)) shared.set(k, new THREE.MeshStandardMaterial({ vertexColors: true, side: m.side, flatShading: m.flatShading, roughness: m.metalness > 0.3 ? 0.4 : 0.6, metalness: m.metalness > 0.3 ? 0.6 : 0 }));
      return shared.get(k);
    };
    const walk = (o) => {
      if (o !== parent && this.moving.has(o)) return;
      if (o.isMesh && o.material.isMeshStandardMaterial) { const k = pick(o.material); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); old.push(o); }
      o.children.forEach(walk);
    };
    walk(parent);
    for (const [material, list] of groups) {
      const parts = list.map((m) => {
        const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(inv.clone().multiply(m.matrixWorld));
        if (!material.map) g.deleteAttribute('uv');
        if (material !== m.material) {
          const n = g.attributes.position.count, col = new Float32Array(n * 3), c = m.material.color;
          for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
          g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        }
        return g;
      });
      this.add(compact(mergeGeometries(parts)), material, 0, 0, 0, parent);
    }
    for (const m of old) { m.removeFromParent(); m.geometry.dispose(); }
  }
  wheel(x, y, z, r, w, hub) {
    this.add(new THREE.TorusGeometry(r - w / 2, w / 2, 12, 28).rotateY(Math.PI / 2), mat(COL.dark, 0.85), x, y, z);
    this.add(new THREE.CylinderGeometry(r - w * 0.7, r - w * 0.7, w * 0.6, 24).rotateZ(Math.PI / 2), hub, x, y, z);
    this.add(new THREE.CylinderGeometry(r * 0.16, r * 0.16, w * 1.05, 12).rotateZ(Math.PI / 2), mat('#8d8a86', 0.4, 0.6), x, y, z);
  }
  propeller(z, y, radius, blade, tipMat, spinner, spinnerR = 0.24) {
    const prop = this.prop = new THREE.Group();
    prop.position.set(0, y, z);
    this.blades = new THREE.Group();
    for (const s of [0, Math.PI]) {
      const arm = new THREE.Group(); arm.rotation.z = s;
      const part = (y0, y1, m) => {
        const g = new THREE.BoxGeometry(1, y1 - y0, 0.07, 6, 10, 1).translate(0, (y0 + y1) / 2, 0), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const t = p.getY(i) / radius, w = 0.13 + 0.17 * Math.sin(Math.min(1, t * 1.05) * Math.PI) * (t < 0.92 ? 1 : 0.8), x = p.getX(i) * w, a = 0.9 - t * 0.65;
          p.setXYZ(i, x * Math.cos(a), p.getY(i), p.getZ(i) * (1 - Math.abs(p.getX(i)) * 1.5) + x * Math.sin(a));
        }
        g.computeVertexNormals(); this.add(g, m, 0, 0, 0, arm);
      };
      part(0.05, radius * 0.84, blade); part(radius * 0.84, radius, tipMat);
      this.blades.add(arm);
    }
    prop.add(this.blades);
    const sg = new THREE.SphereGeometry(spinnerR, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 1, 1.7);
    this.add(sg, spinner, 0, 0, 0.05, prop);
    // Suddig skiva: mjuka stråk och en ljus ring där spetsarna går
    const tex = paint(256, 256, (g, W) => {
      const c = W / 2, gr = g.createRadialGradient(c, c, 0, c, c, c);
      gr.addColorStop(0, 'rgba(50,38,30,.5)'); gr.addColorStop(0.5, 'rgba(50,38,30,.28)'); gr.addColorStop(0.84, 'rgba(50,38,30,.2)');
      gr.addColorStop(0.87, 'rgba(255,225,170,.5)'); gr.addColorStop(0.97, 'rgba(255,225,170,.4)'); gr.addColorStop(1, 'rgba(255,225,170,0)');
      g.fillStyle = gr; g.fillRect(0, 0, W, W);
    });
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    prop.add(this.disc);
    this.body.add(prop);
    this.moving.add(prop);
  }
  radial(z, y, r, count, metal, dark) {
    this.add(new THREE.CylinderGeometry(r * 0.5, r * 0.56, 0.5, 20).rotateX(Math.PI / 2), metal, 0, y, z);
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2, g = new THREE.Group();
      g.position.set(0, y, z); g.rotation.z = a; this.body.add(g);
      this.add(new THREE.CylinderGeometry(r * 0.17, r * 0.19, r * 0.55, 12), dark, 0, r * 0.68, 0, g);
      for (let k = 0; k < 5; k++) this.add(new THREE.CylinderGeometry(r * 0.225, r * 0.225, r * 0.03, 12), metal, 0, r * (0.5 + k * 0.095), 0, g);
      this.add(new THREE.CylinderGeometry(0.02, 0.02, r * 0.6, 6), metal, r * 0.12, r * 0.65, -0.16, g);
    }
  }
  // Pilot i läderhuva med halsduk som fladdrar i fartvinden
  pilot(y, z, scarfColor) {
    const p = this.crew = new THREE.Group();
    this.body.add(p);
    const skin = mat('#d9a27c', 0.7), cap = mat(COL.leather, 0.65);
    this.add(new THREE.SphereGeometry(0.34, 20, 12).scale(1.05, 0.75, 0.75), mat('#7a4c2f', 0.75), 0, y - 0.38, z, p);
    this.add(new THREE.SphereGeometry(0.2, 20, 16), skin, 0, y, z - 0.02, p);
    this.add(new THREE.SphereGeometry(0.222, 22, 16).scale(1, 1.05, 1.05), cap, 0, y + 0.03, z + 0.035, p);
    for (const s of [1, -1]) this.add(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 14).rotateX(Math.PI / 2), mat(COL.brass, 0.3, 0.7), s * 0.09, y + 0.05, z - 0.2, p);
    this.add(new THREE.TorusGeometry(0.17, 0.07, 10, 20).rotateX(Math.PI / 2), mat(scarfColor, 0.85), 0, y - 0.19, z, p);
    const g = new THREE.PlaneGeometry(0.2, 1.5, 2, 16).rotateX(Math.PI / 2).translate(0, 0, 0.75);
    this.scarf = this.add(g, mat(scarfColor, 0.85, 0, { side: THREE.DoubleSide }), 0.08, y - 0.14, z + 0.15, p);
    this.moving.add(p).add(this.scarf);
    this.scarfRest = g.attributes.position.array.slice();
  }
  lamps(span, y, z, tail) {
    const lamp = (color, p, r) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshBasicMaterial({ color, toneMapped: STYLE.light }));
      m.position.set(...p); this.body.add(m); return m;
    };
    this.nav = [lamp(new THREE.Color(3, 0.15, 0.1), [-span / 2, y, z], 0.09), lamp(new THREE.Color(0.1, 3, 0.4), [span / 2, y, z], 0.09)];
    this.strobe = lamp(new THREE.Color(4, 4, 4), tail, 0.08);
    this.tips = [new THREE.Vector3(-span / 2, y, z + 0.4), new THREE.Vector3(span / 2, y, z + 0.4)];
  }
  // sit: hur mycket nosen pekar upp på marken, runt huvudhjulens kontaktpunkt (gearZ)
  finish({ sit = 0, gearZ = 0, eye }) {
    const wheelY = -1.75;
    this.merge(this.body);
    if (this.crew) this.merge(this.crew);
    // Roderutslag i radianer. Positivt fäller bakkanten nedåt, på fenan åt höger.
    const ctl = { pitch: 0, roll: 0, yaw: 0 };
    return {
      root: this.root, tips: this.tips, wheelY, pilot: this.crew, eye: new THREE.Vector3(...eye),
      update: (dt, rpm, night = 0, { ground = false, pitch = 0, roll = 0, yaw = 0 } = {}) => {
        const e = Math.min(1, dt * 14);
        ctl.pitch += (pitch - ctl.pitch) * e; ctl.roll += (roll - ctl.roll) * e; ctl.yaw += (yaw - ctl.yaw) * e;
        for (const f of this.rudders.aileron) f.obj.quaternion.setFromAxisAngle(f.axis, -ctl.roll * f.side * 0.38);
        for (const f of this.rudders.elevator) f.obj.quaternion.setFromAxisAngle(f.axis, -ctl.pitch * 0.42);
        for (const f of this.rudders.rudder) f.obj.quaternion.setFromAxisAngle(f.axis, ctl.yaw * 0.45);
        this.t += dt;
        this.strobe.visible = (this.t % 1.3) < 0.07;
        for (const l of this.nav) l.scale.setScalar(0.5 + night * (ground ? 0.1 : 0.9));
        this.prop.rotation.z += rpm * dt * 0.9;
        const fast = THREE.MathUtils.clamp((rpm - 18) / 25, 0, 1);
        this.blades.visible = fast < 0.95;
        this.disc.material.opacity = fast * 0.6;
        if (sit) {
          this.tilt += ((ground ? sit : 0) - this.tilt) * Math.min(1, dt * 3);
          const c = Math.cos(this.tilt), s = Math.sin(this.tilt);
          this.body.rotation.x = this.tilt;
          this.body.position.set(0, wheelY - (wheelY * c - gearZ * s), gearZ - (wheelY * s + gearZ * c));
        }
        if (this.scarf) {
          const p = this.scarf.geometry.attributes.position, r = this.scarfRest;
          for (let i = 0; i < p.count; i++) {
            const z = r[i * 3 + 2], k = z / 1.5;
            p.setXYZ(i, r[i * 3] + Math.sin(this.t * 9 - z * 4) * 0.12 * k, r[i * 3 + 1] + Math.sin(this.t * 13 - z * 5 + r[i * 3] * 4) * 0.13 * k + 0.12 * k, z);
          }
          p.needsUpdate = true;
          this.scarf.geometry.computeVertexNormals();
        }
      },
    };
  }
}
