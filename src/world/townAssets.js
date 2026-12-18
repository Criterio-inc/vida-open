// Stadens byggstenar: hus med fönster, tak, skrov, kupoler, spiror och lampor.
import * as THREE from 'three';

// ---------- Stadens byggstenar ----------
function roofGeometry() {
  // Sadeltak: nock längs x, enhetsstorlek, botten på y = 0
  const g = new THREE.BufferGeometry();
  const pos = [
    // sluttning mot -z
    -0.5, 0, -0.5, 0.5, 1, 0, 0.5, 0, -0.5, -0.5, 0, -0.5, -0.5, 1, 0, 0.5, 1, 0,
    // sluttning mot +z
    -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, -0.5, 1, 0,
    // gavlar
    -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0,
    0.5, 0, -0.5, 0.5, 1, 0, 0.5, 0, 0.5,
  ];
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function hullGeometry() {
  // Skrov längs x med spetsig för och smalare botten
  const g = new THREE.BoxGeometry(1, 1, 1, 4, 1, 1).translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let k = 1;
    if (x > 0.25) k = 1 - (x - 0.25) / 0.25 * 0.92;
    if (y < 0.2) k *= 0.7;
    p.setZ(i, z * k);
  }
  g.computeVertexNormals();
  return g;
}

function buildingMaterial(night) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.02 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = night;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBLocal;\nvarying vec3 vBNormal;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
vec3 bsc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
#else
vec3 bsc = vec3(1.0);
#endif
vBLocal = (position + vec3(0.5, 0.0, 0.5)) * bsc;
vBNormal = normal;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vBLocal;
varying vec3 vBNormal;
uniform float uNight;
float bh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float win = 0.0;
float lit = 0.0;
if (abs(vBNormal.y) < 0.5) {
  float uw = abs(vBNormal.x) > 0.5 ? vBLocal.z : vBLocal.x;
  vec2 cell = vec2(uw / 3.4, (vBLocal.y - 1.2) / 3.3);
  vec2 f = fract(cell);
  win = step(0.3, f.x) * step(f.x, 0.7) * step(0.32, f.y) * step(f.y, 0.78) * step(0.0, cell.y);
  vec3 glass = vec3(0.22, 0.29, 0.36) + 0.16 * bh(floor(cell) + floor(vBLocal.xz));
  diffuseColor.rgb = mix(diffuseColor.rgb, glass, win * 0.8);
  // På kvällen tänds ungefär hälften av fönstren, i varma och lite kallare toner
  float r = bh(floor(cell) * 1.7 + floor(vBLocal.xz) + 3.1);
  lit = win * step(0.45, r) * uNight;
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += mix(vec3(1.0, 0.72, 0.38), vec3(0.85, 0.9, 1.0), step(0.85, bh(floor(vBLocal.xy) + 9.0))) * lit * 1.8;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, win);');
  };
  return mat;
}

export function createTownAssets(night) {
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
  return {
    wall: { geo: box, mat: buildingMaterial(night), shadow: true },
    roof: { geo: roofGeometry(), mat: std({ flatShading: true, roughness: 0.75, side: THREE.DoubleSide }), shadow: true },
    plain: { geo: box, mat: std({ roughness: 0.9 }), shadow: true },
    hull: { geo: hullGeometry(), mat: std({ roughness: 0.55 }), shadow: true },
    dome: { geo: new THREE.SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1), mat: std({ roughness: 0.6 }), shadow: true },
    spire: { geo: new THREE.ConeGeometry(0.5, 1, 8).translate(0, 0.5, 0), mat: std({ flatShading: true }), shadow: true },
    cyl: { geo: new THREE.CylinderGeometry(0.45, 0.5, 1, 16).translate(0, 0.5, 0), mat: std({ roughness: 0.6 }), shadow: true },
    lamp: { geo: new THREE.CylinderGeometry(0.5, 0.5, 1, 12).translate(0, 0.5, 0), mat: new THREE.MeshStandardMaterial({ emissive: '#ffcc66', emissiveIntensity: 1.6, color: '#ffeecc' }), shadow: false },
  };
}
