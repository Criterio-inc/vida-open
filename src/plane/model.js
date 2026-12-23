// Vidvinges plan: dubbeldäckare med stjärnmotor, öppen sittbrunn och pilot med halsduk.
// Nosen pekar mot -Z. Skevroder, höjdroder och sidroder följer styrningen.
import * as THREE from 'three';
import { Builder, COL, hull, mat, paint, strut, wing, wingPaint } from './parts.js';

// color: planets kulör. Vidvinges eget är rött, rivalens blått.
export function createPlaneModel(color = COL.red) {
  const own = COL.red;
  COL.red = color;
  try { return build(); } finally { COL.red = own; }
}

function build() {
  const b = new Builder();
  const red = mat(COL.red, 0.35), cream = mat(COL.cream, 0.4), dark = mat(COL.dark, 0.6), metal = mat('#a9a39b', 0.35, 0.7);
  const wire = mat('#6d6862', 0.4, 0.6), wood = mat('#8a5a33', 0.5);
  const h = hull([
    [-2.75, 0.62, 0.52, -0.68, 2.1], [-2.0, 0.64, 0.56, -0.72, 2.3], [-1.0, 0.62, 0.58, -0.72, 2.4], [0.2, 0.56, 0.60, -0.62, 2.4], [0.95, 0.50, 0.66, -0.5, 2.3],
    [2.2, 0.34, 0.50, -0.26, 2.1], [3.7, 0.14, 0.42, 0.02, 2], [4.35, 0.04, 0.36, 0.16, 2],
  ]);
  const map = paint(2048, 1024, (g, W, H) => {
    g.fillStyle = COL.red; g.fillRect(0, 0, W, H);
    // Gräddvit pil längs sidan
    h.fill(g, COL.cream, -2.75, 4.35, (z) => -0.16 + (z + 2.75) * 0.045, (z) => 0.2 + (z + 2.75) * 0.012);
    h.fill(g, COL.cream, -2.75, -2.55, -9, null);
    for (const z of [-2.0, -1.1, 1.3, 2.2, 3.1]) h.seam(g, z, 'rgba(50,20,15,.35)');
  });
  b.add(h.geo, new THREE.MeshStandardMaterial({ map, roughness: 0.36, metalness: 0.05 }));

  // Stjärnmotor bakom en smal ringkåpa
  b.radial(-3.05, -0.08, 0.72, 9, metal, dark);
  const cowl = new THREE.LatheGeometry([[0.7, -0.32], [0.78, -0.36], [0.85, -0.25], [0.86, 0.1], [0.8, 0.34], [0.76, 0.33], [0.79, 0.05], [0.76, -0.24], [0.7, -0.32]].map(([x, y]) => new THREE.Vector2(x, y)), 48).rotateX(Math.PI / 2);
  b.add(cowl, mat(COL.red, 0.35, 0.05, { side: THREE.DoubleSide }), 0, -0.08, -3.05);
  b.propeller(-3.6, -0.08, 1.25, wood, mat('#f0c469', 0.4), metal, 0.17);

  // Sittbrunn med läderkant, vindruta och pilot
  b.add(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 28).scale(1, 1, 1.25), mat('#1d1613', 0.9), 0, 0.61, 0.55);
  b.add(new THREE.TorusGeometry(0.36, 0.055, 10, 32).rotateX(Math.PI / 2).scale(1, 1, 1.25), mat(COL.leather, 0.7), 0, 0.635, 0.55);
  b.add(new THREE.CylinderGeometry(0.36, 0.42, 0.34, 20, 1, true, Math.PI * 0.68, Math.PI * 0.64), mat('#cfe3ea', 0.08, 0.1, { transparent: true, opacity: 0.45, side: THREE.DoubleSide }), 0, 0.8, 0.2);
  b.pilot(1.05, 0.6, COL.cream);
  b.add(new THREE.SphereGeometry(0.3, 20, 12).scale(0.75, 0.62, 2.3), red, 0, 0.6, 1.45);

  // Vingar: den övre längre och lite framskjuten
  const W = 9.8, topY = 1.62, lowY = -0.52, tz = -1.45, lz = -0.85;
  const wm = (o) => new THREE.MeshStandardMaterial({ map: wingPaint({ rib: 0.12, ...o }), roughness: 0.5 });
  const ail = [0.14, 0.36];
  b.surface('aileron', wing({ span: W, chord: 1.4, tip: 0.96, dihedral: 0.1, thick: 0.1, round: 0.88, flap: ail }), wm({ tipAt: 0.12, stripe: 0.03, flap: ail }), 0, topY, tz);
  b.surface('aileron', wing({ span: 8.8, chord: 1.3, tip: 0.96, dihedral: 0.22, thick: 0.1, round: 0.88, flap: ail }), wm({ tipAt: 0.12, stripe: 0.03, flap: ail }), 0, lowY, lz);
  for (const s of [1, -1]) {
    const x = s * 3.35, yt = topY + 0.06, yl = lowY + 0.18;
    b.add(strut([x, yl, lz - 0.35], [x, yt, tz - 0.3], 0.05), cream);
    b.add(strut([x, yl, lz + 0.35], [x, yt, tz + 0.4], 0.05), cream);
    b.add(strut([x, yl, lz + 0.35], [x, yt, tz - 0.3], 0.03), cream);
    b.add(strut([s * 0.42, 0.45, -1.75], [s * 0.72, topY, tz - 0.3], 0.04), cream);
    b.add(strut([s * 0.42, 0.45, -0.75], [s * 0.72, topY, tz + 0.4], 0.04), cream);
    for (const d of [-0.2, 0.3]) {
      b.add(strut([s * 0.55, lowY, lz + d], [x, yt, tz + d], 0.012, 1), wire);
      b.add(strut([s * 0.72, topY, tz + d], [x, yl, lz + d], 0.012, 1), wire);
    }
    // Landställ med droppformade hjulkåpor
    b.add(strut([s * 0.42, -0.62, -1.9], [s * 0.98, -1.3, -1.65], 0.055), cream);
    b.add(strut([s * 0.42, -0.62, -1.2], [s * 0.98, -1.3, -1.6], 0.05), cream);
    b.wheel(s * 1.05, -1.38, -1.65, 0.37, 0.2, cream);
    b.add(new THREE.SphereGeometry(0.4, 24, 16).scale(0.42, 0.72, 1.35), red, s * 1.05, -1.18, -1.55);
  }
  b.add(strut([-0.98, -1.36, -1.65], [0.98, -1.36, -1.65], 0.035, 2), cream);

  // Stjärt
  const ele = [0.05, 0.46], rud = [0.16, 0.93];
  b.surface('elevator', wing({ span: 3.5, chord: 1.15, tip: 0.8, sweep: 0.1, thick: 0.08, round: 0.66, flap: ele }), wm({ tipAt: 0.17, ribs: 12, flap: ele }), 0, 0.3, 3.75);
  b.surface('rudder', wing({ span: 2 * 1.45, chord: 1.45, tip: 0.75, sweep: 0.35, thick: 0.08, round: 0.5, half: true, flap: rud }), new THREE.MeshStandardMaterial({ map: wingPaint({ base: COL.red, tip: COL.cream, tipAt: 0.2, ribs: 7, rib: 0.1, flap: rud, half: true }), roughness: 0.45 }), 0, 0.25, 3.85, true);
  b.add(strut([0, 0.0, 3.75], [0, -0.22, 4.1], 0.035, 1.6), cream);
  b.wheel(0, -0.3, 4.15, 0.14, 0.09, cream);
  b.lamps(W, topY + 0.1, tz, [0, 1.72, 4.35]);
  // Sporrhjulets underkant ligger 1,31 över huvudhjulens och 5,8 bakom dem
  return b.finish({ sit: Math.atan2(1.31, 5.8), gearZ: -1.65, eye: [0, 1.12, 0.6] });
}
