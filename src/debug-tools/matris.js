// Mätmatris (VITE_MATNING=matris): planet hänger stilla över ravinen. Telefonen körs varm
// i en halv minut, för den ger full fart bara en kort stund. Sedan prövas en sak i taget,
// med utgångsläget emellan så att en långsam nedgång syns.
import * as THREE from 'three';

export function matrix({ renderer, quality, setDpr, painter, streamer, scene, env, state }, key) {
  const V = window.VIDA, base = { dpr: 1.8, direkt: true, dolj: null };
  const steps = [['värmer', {}, 32], ['bas', {}], ['frusna skuggor', { frys: true }], ['utan mark', { dolj: (m) => m.material === streamer.material }], ['bas', {}], ['utan växter', { dolj: (m) => !!m.userData.vegType }], ['utan vatten', { dolj: (m) => m === env.water }],
    ['bas', {}], ['enfärgat', { over: true }], ['upplösning 1,3', { dpr: 1.3 }], ['upplösning 1,0', { dpr: 1 }], ['bas', {}]];
  let i = -1, end = 0, from = 0, last = 0, times = [], js = 0, n = 0, hidden = [], saving = null;
  const out = [], paint = painter.draw;
  window.__TAURI_INTERNALS__?.invoke('low_power').then((v) => { saving = v; }, () => {});
  renderer.info.autoReset = false;
  painter.draw = () => { const t = performance.now(); paint(); js += performance.now() - t; n++; };
  const z = -1500, x = V.riverX(z);
  const plain = new THREE.MeshBasicMaterial({ color: '#c08060' });
  function use(o) {
    for (const m of hidden) m.layers.enable(0);
    hidden = [];
    const s = { ...base, ...o };
    quality.hold = 1e9; painter.direct = s.direkt; setDpr(s.dpr);
    V.frys = !!s.frys;
    scene.overrideMaterial = s.over ? plain : null;
    if (s.dolj) scene.traverse((m) => { if ((m.isMesh || m.isPoints) && s.dolj(m)) { m.layers.disable(0); hidden.push(m); } });
  }
  requestAnimationFrame(async function f(now) {
    if (!state().started) { requestAnimationFrame(f); return; }
    if (i < 0) { await V.teleport(x, z, 45, 0.3, 1); V.cruise = { dx: 0, dz: 0, speed: 0 }; }
    requestAnimationFrame(f);
    const { calls, triangles } = renderer.info.render; renderer.info.reset();
    if (now > from && last) times.push(now - last);
    last = now;
    if (i >= steps.length || now < end) return;
    if (i >= 0 && times.length) {
      const s = times.sort((a, b) => a - b), sum = s.reduce((a, b) => a + b, 0);
      out.push({ steg: steps[i][0], ms: +(sum / s.length).toFixed(1), median: +s[s.length >> 1].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), rita: +(js / n).toFixed(1), calls, tri: Math.round(triangles / 1000), spar: saving });
      localStorage.setItem(key, JSON.stringify(out));
    }
    i++; times = []; js = n = 0;
    if (i >= steps.length) { use({}); return; }
    use(steps[i][1]); from = now + 1500; end = now + (steps[i][2] ?? 6) * 1000;
  });
}
