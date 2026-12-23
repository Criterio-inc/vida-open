// Terrängens material: vertexfärger från arbetstrådarna plus detaljer i skuggningen.
// Klipporna får skikt per pixel efter höjden (röd sandsten och grått berg), med
// ljusa hyllkanter och mörka skrevor. Sanden får svaga vindribbor nära kameran.
// Ytan ritas mjuk: platta facetter på 4 m-trianglar blev ett brus av ljusa och mörka trekanter.
import * as THREE from 'three';
import { STYLE } from '../style.js';
import { matt, addSky } from '../matt.js';

export function createTerrainMaterial(origin) {
  const mat = matt({ vertexColors: true, roughness: 0.96, metalness: 0.0 });
  // Skuggkartan ritar annars bara baksidan, och marken har ingen baksida mot solen
  mat.shadowSide = THREE.FrontSide;
  // Telefonen: kortare räkning för stenens och sandens finaste variation
  const lite = (full, short) => (STYLE.light ? short : full);
  mat.onBeforeCompile = (sh) => {
    addSky(sh);
    sh.uniforms.uOrigin = origin;
    sh.uniforms.uAO = { value: STYLE.ao ? 1 : 0 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 rock;\nattribute float ao;\nattribute float wall;\nvarying vec4 vSoil;\nvarying float vWall;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSoil = vec4(rock, ao);\nvWall = wall;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vSoil;
varying float vWall;
uniform vec3 uOrigin;
uniform float uAO;
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
vec3 lin(vec3 c){ return ${lite('pow(c, vec3(2.2))', 'c * (c * (c * 0.305306 + 0.682171) + 0.0125229)')}; }
// Skikt: band om 3,25 m (en fjärdedel av ravinens terrasser), lätt vågiga
// Klippa som på omslaget: jämn persikofärgad sten, ljusare upptill,
// bara svag och rund variation (inga ränder, inga lodräta strimmor).
vec3 strata(float y, vec2 wp, vec3 a, vec3 b, vec3 c, vec3 cap){
  float broad = vn(vec2(y * 0.03, (wp.x + wp.y) * 0.004));
  vec3 col = mix(c, a, smoothstep(0.2, 0.8, broad));
  col = mix(col, cap, smoothstep(40.0, 110.0, y) * 0.35);
  float n = ${lite('vn(wp * 0.06 + y * 0.05) * 0.6 + vn(wp * 0.25 - y * 0.2) * 0.4', 'vn(wp * 0.09 + y * 0.07)')};
  col *= 0.95 + 0.08 * n;
  return mix(col, b, 0.15 * ${lite('vn(wp * 0.02)', 'broad')});
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
// Läge och lutning räknas fram ur det som ljuset redan behöver
vec3 vWPos = cameraPosition - vViewPosition * mat3(viewMatrix);
vec3 vRock = vSoil.xyz;
float vAO = vSoil.w;
float vNY = dot(normalize(vNormal), viewMatrix[1].xyz);
float dist = length(vWPos - cameraPosition);
vec2 wp = vWPos.xz + uOrigin.xz;
float near = smoothstep(700.0, 40.0, dist);
// Klippa där ytan lutar, mjukt överblandat efter den utjämnade normalen
// Sten där ytan lutar, och i hela ravinväggen (även avsatserna), som på omslaget
float cliff = max(smoothstep(0.12, 0.3, 1.0 - vNY), smoothstep(0.3, 0.8, vWall));
// Ytans egen lutning: ett högt språng mellan två markpunkter är berg ända ner till foten, utan taggar av sand
vec3 face = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
cliff = max(cliff, smoothstep(0.3, 0.5, 1.0 - abs(face.y)));
if (vRock.x > 0.01) diffuseColor.rgb = mix(diffuseColor.rgb, strata(vWPos.y, wp, lin(vec3(0.84,0.47,0.31)), lin(vec3(0.88,0.53,0.36)), lin(vec3(0.76,0.40,0.27)), lin(vec3(0.93,0.66,0.48))), vRock.x * cliff);
if (vRock.y > 0.01) diffuseColor.rgb = mix(diffuseColor.rgb, strata(vWPos.y * 0.8, wp, lin(vec3(0.55,0.53,0.50)), lin(vec3(0.62,0.60,0.56)), lin(vec3(0.42,0.41,0.40)), lin(vec3(0.70,0.68,0.64))), vRock.y * cliff);
// Vindribbor i sanden
if (near > 0.0 && vRock.z > 0.01) {
float rib = sin(dot(wp, vec2(0.83, 0.55)) * 1.6 + vn(wp * 0.04) * 7.0);
diffuseColor.rgb *= 1.0 + rib * 0.045 * vRock.z * (1.0 - cliff) * near;
}
// Svackor och klippfötter mörkare (stil b och c)
diffuseColor.rgb *= mix(1.0, vAO, uAO);
// Fint korn nära kameran
${lite('float grain = vn(wp*0.9)*0.6 + vn(wp*3.7)*0.4;', 'float grain = 0.5;\nif (near > 0.3) grain = vn(wp*1.4);')}
diffuseColor.rgb *= mix(1.0, 0.9 + grain*0.18, near * (1.0 - max(vRock.x, vRock.y) * 0.6));`);
  };
  return mat;
}
