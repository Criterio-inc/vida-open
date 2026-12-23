// Grafikstil för stilproven. Välj med ?stil=a, b eller c i adressen.
//  a: skarp low-poly (skikt, facetter, rikare växter)
//  b: som a, plus långa skuggor från terrängen och mörkare svackor
//  c: som b, plus dis i dalarna och varmare, målad färgton
const query = new URLSearchParams(globalThis.location?.search || '');
const param = query.get('stil');
// Telefon och surfplatta: pekreglage, lutningsstyrning och lättare grafik. ?mobil=1 provar det på datorn.
export const MOBILE = query.get('mobil') === '1' || (query.get('mobil') !== '0' && !!globalThis.matchMedia?.('(pointer: coarse)').matches);
export const STIL = ['a', 'b', 'c'].includes(param) ? param : 'c';
export const STYLE = {
  name: STIL,
  farShadows: STIL !== 'a',
  ao: STIL !== 'a',
  heightFog: STIL === 'c',
  paint: STIL === 'c',
  shadowSize: MOBILE ? 2048 : 4096,
  shadowRadius: MOBILE ? 260 : 420, // meter runt planet som får skuggor
  light: MOBILE, // telefonen klarar ungefär en halv miljon trianglar per bild
};

// Stil c: dis som ligger tätare lågt, så att dalar och ravinbottnar får ett ljust
// dis på avstånd medan krön och berg står klarare. Byter three:s dimma globalt
// innan något material kompileras.
import * as THREE from 'three';
if (STYLE.heightFog) {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n  varying float vFogDepth;\n  varying float vFogY;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n  vFogDepth = - mvPosition.z;\n  vFogY = dot(viewMatrix[1].xyz, mvPosition.xyz - viewMatrix[3].xyz);\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying float vFogY;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
  C.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  // Dalgångsdis: tätare nära marken, tunnar ut uppåt
  float low = exp( - max( vFogY - 8.0, 0.0 ) / 85.0 );
  float valley = ( 1.0 - exp( - vFogDepth * 0.0009 ) ) * low * 0.45;
  fogFactor = clamp( max( fogFactor, valley ), 0.0, 1.0 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;
}
