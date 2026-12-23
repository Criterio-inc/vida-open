#!/usr/bin/env node
// Vad ritas? Räknar ritanrop per sorts föremål i telefonläge, hemma och i luften.
// På telefonen är det hörnpunkterna som kostar, inte bildpunkterna. Dev-servern ska köra.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  defaultViewport: { width: 874, height: 402, deviceScaleFactor: 3, isMobile: true, hasTouch: true, isLandscape: true }, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] });
const p = await b.newPage(); await p.goto('http://localhost:5195/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => /tryck/i.test(document.getElementById('loadtext').textContent), { timeout: 60000 });
await p.touchscreen.tap(422, 340); await new Promise((r) => setTimeout(r, 2500));
const rakna = (namn) => p.evaluate((namn) => {
  const V = window.VIDA, R = V.renderer, orig = R.renderBufferDirect, o = {};
  let tri = 0, horn = 0, tot = 0, skugga = 0;
  R.renderBufferDirect = function (cam, sc, geo, mat, obj, group) {
    let r = obj; const vag = []; while (r && r !== V.scene) { if (r.name) vag.unshift(r.name); r = r.parent; }
    const s = mat.isMeshDepthMaterial || mat.isMeshDistanceMaterial;
    const k = (s ? 'SKUGGA ' : '') + (obj.material === V.streamer.material ? 'mark' : obj.userData.vegType ? `växt ${obj.userData.vegType}` : vag[0] || `${obj.type}/${obj.material?.type}/${obj.geometry.type}/${obj.parent?.type}${obj.parent?.children.length}`);
    const n = (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * (obj.isInstancedMesh ? obj.count : 1);
    o[k] = o[k] || [0, 0]; o[k][0]++; o[k][1] += Math.round(n); tri += n; horn += geo.attributes.position.count * (obj.isInstancedMesh ? obj.count : 1); tot++; if (s) skugga++;
    return orig.call(this, cam, sc, geo, mat, obj, group);
  };
  R.shadowMap.needsUpdate = true; V.painter.draw(); R.renderBufferDirect = orig;
  return { namn, anrop: tot, varavSkugga: skugga, hornpunkter: Math.round(horn / 1000) + 'k', trianglar: Math.round(tri / 1000) + 'k', lista: Object.entries(o).sort((a, b) => b[1][0] - a[1][0]).slice(0, 26).map(([k, v]) => `${v[0]} st ${Math.round(v[1] / 1000)}k ${k}`) };
}, namn);
const visa = (r) => { console.log(`${r.namn}: ${r.anrop} ritanrop (${r.varavSkugga} skugga), ${r.trianglar} trianglar, ${r.hornpunkter} hörnpunkter`); if (!process.argv.includes('--kort')) console.log('  ' + r.lista.join('\n  ')); };
visa(await rakna('hemma'));
await p.evaluate(async () => { const V = window.VIDA, z = -1500; await V.teleport(V.riverX(z), z, 45, 0.3, 48); }); await new Promise((r) => setTimeout(r, 500));
visa(await rakna('i luften'));
await b.close();
