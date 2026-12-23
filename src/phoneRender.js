// Telefonens korta väg till skärmen. Datorn ritar världen i ett mellanlager med hög färgprecision
// och lägger glöd och färgton i egna pass. Det räcker för att fälla en telefon när den har gått varm.
// Här räknar varje material ut den färdiga färgen själv och ritar rakt på skärmen, som har
// billig kantutjämning inbyggd. Fotoläget använder datorns väg, där får det ta tid.
import * as THREE from 'three';
import { STYLE } from './style.js';

const C = THREE.ShaderChunk;
C.vida_finish = '';
if (STYLE.light) {
  // Samma färgton som gradePass har mitt på dagen. TONE_MAPPING finns bara när målet är skärmen.
  C.vida_finish = `#if defined( TONE_MAPPING )
  {
    vec3 vc = toneMapping( gl_FragColor.rgb );
    // Skärmens färgkurva, räknad med rötter i stället för pow
    vec3 s1 = sqrt( max( vc, vec3( 0.0 ) ) ), s2 = sqrt( s1 ), s3 = sqrt( s2 );
    vc = max( 0.585122381 * s1 + 0.783140355 * s2 - 0.368262736 * s3, vec3( 0.0 ) );
    float vl = dot( vc, vec3( 0.299, 0.587, 0.114 ) );
    vc = mix( vec3( vl ), vc, 1.06 );
    vc *= mix( vec3( 1.0 ), vec3( 0.093, 0.151, 0.317 ), 0.12 * ( 1.0 - smoothstep( 0.0, 0.55, vl ) ) );
    vc *= mix( vec3( 1.0 ), vec3( 1.15, 1.021, 0.857 ), 0.12 * smoothstep( 0.45, 1.0, vl ) );
    gl_FragColor.rgb = vc;
  }
#endif`;
  // Tonen läggs efter diset, precis som i datorns väg
  C.tonemapping_fragment = '';
  C.colorspace_fragment = '';
  C.fog_fragment += `\n${C.vida_finish}\n`;
}

// Ritar sådant som dyker upp senare en gång i förväg, så att grafikkortet har allt klart
export function warmUp(renderer, objects, draw) {
  const parts = [], roots = objects.map((o) => [o, o.visible]);
  for (const [o] of roots) { o.visible = true; o.traverse((p) => { parts.push([p, p.frustumCulled]); p.frustumCulled = false; }); }
  renderer.shadowMap.needsUpdate = true;
  draw();
  for (const [p, c] of parts) p.frustumCulled = c;
  for (const [o, v] of roots) o.visible = v;
  renderer.shadowMap.needsUpdate = true;
}

export function createPainter({ renderer, scene, camera, composer, photo, size }) {
  const painter = { direct: STYLE.light, draw };
  let sized = !STYLE.light;
  const space = (direct) => { renderer.outputColorSpace = direct ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace; };
  function draw() {
    const direct = painter.direct && !photo.active;
    space(direct);
    if (direct) { sized = false; renderer.render(scene, camera); return; }
    if (!sized) { sized = true; size(); }
    composer.render();
  }
  space(painter.direct);
  return painter;
}
