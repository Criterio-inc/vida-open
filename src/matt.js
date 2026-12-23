// Matta ytor (mark, växter, hus, moln). Datorn räknar dem med samma ljus som blanka material.
// Telefonen använder en enklare räkning utan speglingar, som ger nästan samma ton för hälften av arbetet.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { STYLE } from './style.js';

// Himlens och markens ljus, som annars kommer ur miljökartan. Uppdateras av environment.js.
export const skyLight = { up: { value: new THREE.Color() }, down: { value: new THREE.Color() } };

export function matt(options) {
  if (!STYLE.light) return new THREE.MeshStandardMaterial(options);
  const { roughness, metalness, ...rest } = options;
  const mat = new THREE.MeshLambertMaterial(rest);
  mat.onBeforeCompile = addSky;
  return mat;
}

// Material med egna tillägg i skuggningen lägger på himmelsljuset med samma anrop
export function addSky(sh) {
  if (!STYLE.light) return;
  sh.uniforms.uSkyUp = skyLight.up;
  sh.uniforms.uSkyDown = skyLight.down;
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uSkyUp;\nuniform vec3 uSkyDown;')
    .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nirradiance += mix(uSkyDown, uSkyUp, dot(normal, viewMatrix[1].xyz) * 0.5 + 0.5);');
}

// Telefonens tid går åt till hörnpunkter, inte till bildpunkter. Här delar trianglarna hörn med
// varandra, vilket är upp till fem gånger färre. flat: ytan ritas kantig ändå, så normalerna får jämnas ut.
export function compact(geo, flat = false) {
  if (!STYLE.light) return geo;
  if (flat) { geo.deleteAttribute('normal'); geo.deleteAttribute('uv'); }
  const g = mergeVertices(geo, 1e-3);
  if (flat) g.computeVertexNormals();
  return g;
}
