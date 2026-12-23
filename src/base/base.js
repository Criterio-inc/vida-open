// Hemmabasen i världen: hangaren, det som står runt den, ljuset på kvällen och kollisionslådorna.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Builder, paint } from '../plane/parts.js';
import { HOME, fromHome } from '../world/home.js';
import { buildHangar, HANGAR_BOXES, BEACON, LIGHT_ANCHOR } from './hangar.js';
import { buildProps, runwayDecal, yardDecal, windsock, lightString } from './props.js';
import { STYLE } from '../style.js';

const TURN = 1.22; // hangarporten vetter mot banan och lite mot startplatsen
// Punkt i hangarens mått till basens mått
const place = (x, y, z) => {
  const c = Math.cos(TURN), s = Math.sin(TURN);
  return [HOME.hangar.u + x * c + z * s, y, -HOME.hangar.v - x * s + z * c];
};

export function homeColliders() {
  const out = [], angle = -(HOME.heading + TURN);
  for (const [x, z, hw, hd, y0, y1] of HANGAR_BOXES) {
    const [u, , zz] = place(x, 0, z), p = fromHome(u, -zz);
    out.push(p.x, p.z, hw, hd, angle, HOME.y + y0, HOME.y + y1);
  }
  const mast = fromHome(-19, -52);
  out.push(mast.x, mast.z, 0.15, 0.15, 0, HOME.y, HOME.y + 7);
  return new Float32Array(out);
}

export class HomeBase {
  constructor(world, streamer) {
    const root = this.root = new THREE.Group();
    root.position.set(HOME.x, HOME.y, HOME.z); root.rotation.y = HOME.heading;
    world.add(root);
    streamer.solids.add('home', homeColliders(), HOME.x, HOME.z, 200);
    this.t = 0;

    // Allt som lyser. Färgen är den på dagen, kvällen tänder den.
    const lit = (color, emissive, o = {}) => new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0, roughness: 0.5, ...o });
    const glow = this.glow = {
      bulb: lit('#fff3da', '#ffc97a'), runway: lit('#fff3da', '#ffd9a0'), end: lit('#e0765a', '#ff5a3a'),
      window: lit('#4d6470', '#ffb765', { roughness: 0.15, metalness: 0.2 }),
      sign: lit('#ffffff', '#ffd2a0', { roughness: 0.6 }),
      lining: lit('#dcc7a6', '#ffa862', { roughness: 0.9, side: THREE.DoubleSide }),
    };
    this.levels = { bulb: 3.2, runway: 3.4, end: 3, window: 1.5, sign: 0.55, lining: 0.42 };

    const b = new Builder();
    root.add(b.root);
    const hangar = new THREE.Group();
    hangar.position.set(...place(0, 0, 0)); hangar.rotation.y = TURN;
    b.body.add(hangar);
    buildHangar(b, hangar, glow);
    buildProps(b, b.body, glow);
    // Ljusslingor från hangaren till en stolpe vid bordet
    const post = [-22.5, 4.3, 126];
    b.add(new THREE.CylinderGeometry(0.07, 0.09, 4.4, 8), new THREE.MeshStandardMaterial({ color: '#8a5a38', roughness: 0.85 }), post[0], 2.2, post[2]);
    lightString(b, b.body, place(-LIGHT_ANCHOR[0], LIGHT_ANCHOR[1] - 0.8, LIGHT_ANCHOR[2]), post, 1.1, 13, glow.bulb);
    b.merge(b.body);
    b.body.traverse((o) => { if (o.isMesh) o.name = 'hemma'; });

    root.add(runwayDecal());
    const yard = yardDecal(40, 36); yard.position.set(-27, 0.03, 98); root.add(yard);

    // Ljuspölar på marken: ett sken som läggs ovanpå, billigare än riktiga lampor
    const spot = paint(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,190,110,1)'); r.addColorStop(0.4, 'rgba(255,170,90,.38)'); r.addColorStop(1, 'rgba(255,160,80,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
    this.pool = new THREE.MeshBasicMaterial({ map: spot, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12, fog: false });
    const pools = [];
    const light = (x, z, w, d = w, r = 0) => pools.push(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(r).translate(x, 0.06, z));
    const [hx, , hz] = place(0, 0, 3); light(hx, hz, 26, 20, TURN);
    const [ox, , oz] = place(12, 0, 1); light(ox, oz, 10);
    light(-24, 118, 9); light(-26, 129, 13);
    for (let v = -HOME.half; v <= HOME.half + 1; v += HOME.half / 6) for (const s of [-1, 1]) light(s * (HOME.width + 1.2), -v, 7);
    this.pools = new THREE.Mesh(mergeGeometries(pools), this.pool); this.pools.renderOrder = 2; root.add(this.pools);

    this.sock = windsock(); this.sock.root.position.set(-19, 0, 52); root.add(this.sock.root);

    // Fyren på tornet, som syns på långt håll
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.1, 0.5), toneMapped: STYLE.light, fog: false }));
    this.beacon.position.set(...place(...BEACON)); root.add(this.beacon);
    this.garden(streamer.veg);
  }

  // Några utvalda träd och buskar runt husen
  garden(veg) {
    const plant = (type, list, hue) => {
      const im = new THREE.InstancedMesh(veg[type].geo, veg[type].mat, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
      list.forEach(([u, v, s], i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.4);
        im.setMatrixAt(i, m.compose(new THREE.Vector3(u, type === 'bush' ? s * 0.25 : -0.15, -v), q, new THREE.Vector3(s, s, s)));
        im.setColorAt(i, c.setHSL(hue + (i % 3) * 0.015, 0.36, 0.33 + (i % 4) * 0.02));
      });
      im.castShadow = im.receiveShadow = true;
      this.root.add(im);
    };
    plant('tree', [[-31, -134, 1.5], [-46, -72, 1.25], [-58, -128, 1.6], [-19, -34, 1.1], [22, -96, 1.2], [23.5, -140, 1]], 0.19);
    plant('bush', [[-48, -118, 1.5], [-50, -116, 1.1], [-34, -137, 1.2], [-29, -76, 1], [-27, -74.5, 0.7], [-43, -71, 1.4], [19, -112, 0.9], [19.5, -124.5, 1], [-65, -95, 1.7], [-64.5, -109, 1.3], [-17, -49, 0.6], [-21, -50, 0.7]], 0.17);
  }

  // night: 0 till 1. wind: vinden i världens axlar. focus: planets läge.
  update(dt, night, wind, focus) {
    const d = Math.hypot(focus.x - HOME.x, focus.z - HOME.z);
    this.root.visible = d < 9000;
    if (!this.root.visible) return;
    this.t += dt;
    for (const k in this.levels) this.glow[k].emissiveIntensity = this.levels[k] * Math.max(night, k === 'lining' ? 0.12 : 0);
    this.pool.opacity = night * 0.5; this.pools.visible = night > 0.01;
    this.beacon.visible = this.t % 1.8 < 0.5;
    this.beacon.scale.setScalar(1 + d / 260); // växer med avståndet så att den syns hem
    if (d < 1500) { const c = Math.cos(HOME.heading), s = Math.sin(HOME.heading); this.sock.update(dt, wind.x * c - wind.z * s, wind.x * s + wind.z * c); }
  }
}
