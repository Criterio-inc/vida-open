// Ett litet högvingat propellerplan i rött och vitt. Nosen pekar mot -Z.
import * as THREE from 'three';

export function createPlaneModel() {
  const root = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#f3efe7', roughness: 0.45, metalness: 0.05 });
  const red = new THREE.MeshStandardMaterial({ color: '#c62e26', roughness: 0.4, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2b2a2c', roughness: 0.6 });
  const glass = new THREE.MeshStandardMaterial({ color: '#3d5a6e', roughness: 0.05, metalness: 0.6 });

  const add = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    root.add(m);
    return m;
  };

  // Flygkropp: en avsmalnande låda via skalade vertexar
  const body = new THREE.BoxGeometry(1.25, 1.35, 7.4, 1, 1, 6);
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    const t = (z + 3.7) / 7.4; // 0 i nosen, 1 i stjärten
    const narrow = t < 0.45 ? 1 : 1 - (t - 0.45) * 1.25;
    p.setX(i, p.getX(i) * Math.max(0.28, narrow));
    let y = p.getY(i) * Math.max(0.35, narrow);
    if (t > 0.45 && p.getY(i) < 0) y += (t - 0.45) * 0.9; // stjärten lyfts
    if (t < 0.12 && p.getY(i) > 0) y -= (0.12 - t) * 2.2; // motorkåpan sluttar
    p.setY(i, y);
  }
  body.computeVertexNormals();
  add(body, white, 0, 0, 0.6);

  // Rött band längs sidan
  const stripe = new THREE.BoxGeometry(1.28, 0.22, 4.6);
  add(stripe, red, 0, -0.12, 0.1);

  // Motorkåpa
  add(new THREE.CylinderGeometry(0.55, 0.62, 0.9, 12).rotateX(Math.PI / 2), red, 0, -0.05, -3.35);
  add(new THREE.ConeGeometry(0.2, 0.42, 10).rotateX(-Math.PI / 2), dark, 0, -0.05, -4.0);

  // Ruta
  const cab = new THREE.BoxGeometry(1.15, 0.6, 1.5);
  const cp = cab.attributes.position;
  for (let i = 0; i < cp.count; i++) if (cp.getY(i) > 0 && cp.getZ(i) < 0) cp.setZ(i, cp.getZ(i) + 0.55);
  cab.computeVertexNormals();
  add(cab, glass, 0, 0.62, -1.5);

  // Vinge (högvinge) med röda spetsar
  add(new THREE.BoxGeometry(10.6, 0.14, 1.55), white, 0, 0.98, -1.1);
  add(new THREE.BoxGeometry(0.9, 0.16, 1.57), red, 5.0, 0.98, -1.1);
  add(new THREE.BoxGeometry(0.9, 0.16, 1.57), red, -5.0, 0.98, -1.1);
  // Stöttor
  for (const s of [1, -1]) {
    const strut = add(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 5), white, s * 1.5, 0.2, -1.1);
    strut.rotation.z = s * 1.05;
  }

  // Stabilisator och fena
  add(new THREE.BoxGeometry(3.8, 0.1, 0.95), white, 0, 0.42, 3.95);
  add(new THREE.BoxGeometry(0.8, 0.12, 0.96), red, 1.55, 0.42, 3.95);
  add(new THREE.BoxGeometry(0.8, 0.12, 0.96), red, -1.55, 0.42, 3.95);
  const fin = new THREE.BoxGeometry(0.1, 1.5, 1.2);
  const fp = fin.attributes.position;
  for (let i = 0; i < fp.count; i++) if (fp.getY(i) > 0) fp.setZ(i, fp.getZ(i) + 0.45);
  fin.computeVertexNormals();
  add(fin, red, 0, 1.1, 3.95);

  // Landställ
  for (const s of [1, -1]) {
    const leg = add(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 5), dark, s * 0.85, -0.95, -0.6);
    leg.rotation.z = s * 0.5;
    add(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 12).rotateZ(Math.PI / 2), dark, s * 1.15, -1.45, -0.6);
  }
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.8, 5), dark, 0, -0.85, -3.0);
  add(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 12).rotateZ(Math.PI / 2), dark, 0, -1.3, -3.0);

  // Propeller: blad + suddig skiva vid hög varv
  const prop = new THREE.Group();
  prop.position.set(0, -0.05, -4.05);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.0, 0.05), dark);
  prop.add(blade);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.0, 24),
    new THREE.MeshBasicMaterial({ color: '#2b2a2c', transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide }),
  );
  prop.add(disc);
  root.add(prop);

  // Positionsljus: rött vänster, grönt höger, vitt blinkande på fenan
  const lamp = (color, x, y, z, r = 0.12) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    m.position.set(x, y, z);
    root.add(m);
    return m;
  };
  const navL = lamp(new THREE.Color(3, 0.15, 0.1), -5.42, 0.98, -1.1);
  const navR = lamp(new THREE.Color(0.1, 3, 0.4), 5.42, 0.98, -1.1);
  const strobe = lamp(new THREE.Color(4, 4, 4), 0, 1.95, 4.45, 0.1);
  let tStrobe = 0;

  // Vingspetsar (för virvelspår) i lokala koordinater
  const tips = [new THREE.Vector3(-5.35, 0.98, -0.6), new THREE.Vector3(5.35, 0.98, -0.6)];

  return {
    root,
    tips,
    wheelY: -1.75, // hjulens underkant relativt planets origo
    update(dt, rpm, night = 0) {
      tStrobe += dt;
      strobe.visible = (tStrobe % 1.3) < 0.07;
      const k = 0.4 + night * 0.9;
      navL.scale.setScalar(k); navR.scale.setScalar(k);
      prop.rotation.z += rpm * dt * 0.9;
      const fast = THREE.MathUtils.clamp((rpm - 18) / 25, 0, 1);
      blade.visible = fast < 0.95;
      disc.material.opacity = fast * 0.28;
    },
  };
}
