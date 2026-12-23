// Växternas och stenarnas geometri och material (instansierade).
import * as THREE from 'three';
import { matt, addSky, compact } from '../matt.js';
import { STYLE } from '../style.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function cactusGeometry() {
  const parts = [];
  parts.push(new THREE.CylinderGeometry(0.32, 0.38, 5, 7, 1).translate(0, 2.5, 0));
  parts.push(new THREE.SphereGeometry(0.32, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 5, 0));
  for (const [side, y, h] of [[1, 2.2, 1.7], [-1, 2.9, 1.3]]) {
    parts.push(new THREE.CylinderGeometry(0.22, 0.24, 0.8, 6).rotateZ(Math.PI / 2).translate(side * 0.65, y, 0));
    parts.push(new THREE.CylinderGeometry(0.22, 0.24, h, 6).translate(side * 1.0, y + h / 2, 0));
    parts.push(new THREE.SphereGeometry(0.22, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2).translate(side * 1.0, y + h, 0));
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

// Lövträd: stam som grenar sig och en krona av flera klumpar, mörkare undertill
function treeGeometry() {
  const brown = new THREE.Color('#6b4a33');
  const parts = [
    paintGeo(new THREE.CylinderGeometry(0.16, 0.3, 2.8, 5).translate(0, 1.4, 0).toNonIndexed(), brown),
    paintGeo(new THREE.CylinderGeometry(0.08, 0.14, 1.6, 4).rotateZ(-0.6).translate(0.45, 3.0, 0).toNonIndexed(), brown),
    paintGeo(new THREE.CylinderGeometry(0.08, 0.13, 1.4, 4).rotateZ(0.7).translate(-0.4, 2.9, 0.1).toNonIndexed(), brown),
  ];
  const blobs = [[0, 4.0, 0, 2.0], [1.3, 3.7, 0.4, 1.4], [-1.2, 3.8, -0.3, 1.5], [0.2, 4.9, -0.5, 1.3], [-0.3, 3.4, 1.1, 1.2]];
  for (const [x, y, z, r] of blobs) parts.push(shade(roughen(new THREE.IcosahedronGeometry(r, 0).scale(1.15, 0.8, 1.15), r * 0.12).translate(x, y, z), 0.62, 1.0));
  return mergeGeometries(parts);
}

// Buske: tre till fyra klumpar som bildar en tuva
function bushGeometry() {
  const parts = [];
  const lumps = STYLE.light ? [[0.08, 0.1, 0.02, 0.86], [-0.55, 0, -0.2, 0.62]] : [[0, 0.1, 0, 0.8], [0.6, 0, 0.25, 0.55], [-0.5, 0, -0.2, 0.6], [0.1, 0.35, -0.45, 0.45]];
  for (const [x, y, z, r] of lumps) {
    parts.push(shade(roughen(new THREE.IcosahedronGeometry(r, 0).scale(1, 0.75, 1), r * 0.15).translate(x, y, z), 0.6, 1.0));
  }
  return mergeGeometries(parts);
}

// Sten: ojämn tolvsidig klump, plattare än hög
function rockGeometry() {
  return roughen(new THREE.DodecahedronGeometry(1, 0).scale(1, 0.62, 0.9), 0.18).translate(0, 0.1, 0);
}

// Flytta hörnen lite slumpmässigt (samma hörn i alla ytor flyttas lika, så inga hål)
function roughen(g, amt) {
  g = g.index ? g.toNonIndexed() : g;
  const p = g.attributes.position;
  const key = (x, y, z) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
  const off = new Map();
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  for (let i = 0; i < p.count; i++) {
    const k = key(p.getX(i), p.getY(i), p.getZ(i));
    if (!off.has(k)) off.set(k, [rnd() * amt, rnd() * amt, rnd() * amt]);
    const o = off.get(k);
    p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
  }
  g.computeVertexNormals();
  return g;
}

// Vertexfärg som mörknar nedåt: ger volym åt kronor och buskar
function shade(g, low, high) {
  g = g.index ? g.toNonIndexed() : g;
  g.computeBoundingBox();
  const b = g.boundingBox, p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const t = (p.getY(i) - b.min.y) / Math.max(0.001, b.max.y - b.min.y);
    const v = low + (high - low) * Math.min(1, t * 1.3);
    col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Instansfärgen ska bara färga kronan, inte stammen (stammen är brun, blå < 0,45)
function crownTint(mat) {
  mat.onBeforeCompile = (sh) => {
    addSky(sh);
    // Låt three räkna färgen som vanligt och återställ sedan stammens egen färg
    sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
      #if defined( USE_INSTANCING_COLOR ) && defined( USE_COLOR )
        if (color.z < 0.45) vColor.xyz = color.xyz;
      #endif`);
  };
  return mat;
}

function paintGeo(g, c) {
  const col = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Gran: tre staplade koner och en kort stam
function pineGeometry() {
  const white = new THREE.Color('#ffffff');
  const parts = [paintGeo(new THREE.CylinderGeometry(0.2, 0.3, 2.2, 5).translate(0, 1.1, 0).toNonIndexed(), new THREE.Color('#5a3f2c'))];
  const tiers = [[2.6, 5.0, 1.6], [2.0, 4.2, 4.2], [1.3, 3.4, 6.6]];
  for (const [r, h, y] of tiers) parts.push(paintGeo(new THREE.ConeGeometry(r, h, 7, 1).translate(0, y + h / 2, 0).toNonIndexed(), white));
  return mergeGeometries(parts);
}

// Grastuva: några smala blad i kors
function grassGeometry() {
  const parts = [];
  for (let k = 0; k < 3; k++) {
    const g = new THREE.ConeGeometry(0.35, 1.1, 3, 1, true).translate(0, 0.55, 0);
    g.rotateY(k * 2.1); g.rotateZ((k - 1) * 0.25);
    parts.push(g.toNonIndexed());
  }
  return mergeGeometries(parts);
}

export function createVegAssets() {
  return {
    bush: { geo: compact(bushGeometry(), true), mat: matt({ flatShading: true, roughness: 0.95, vertexColors: true }), shadow: true },
    tree: { geo: compact(treeGeometry(), true), mat: crownTint(matt({ flatShading: true, roughness: 0.9, vertexColors: true })), shadow: true },
    cactus: { geo: compact(cactusGeometry(), true), mat: matt({ flatShading: true, roughness: 0.8 }), shadow: true },
    rock: { geo: compact(rockGeometry(), true), mat: matt({ flatShading: true, roughness: 1 }), shadow: true },
    pine: { geo: compact(pineGeometry(), true), mat: crownTint(matt({ flatShading: true, roughness: 0.9, vertexColors: true })), shadow: true },
    grass: { geo: compact(grassGeometry(), true), mat: matt({ flatShading: true, roughness: 1, side: THREE.DoubleSide }), shadow: false },
  };
}
