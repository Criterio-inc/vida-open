#!/usr/bin/env node
// Fotar hemmabasen i riktig Chrome från fasta vinklar. Kräver att dev-servern kör.
// node scripts/hembilder.mjs <mapp> [--mobil] [--bara namn,namn]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const out = process.argv[2], mobil = process.argv.includes('--mobil');
if (!out) throw new Error('Ange en mapp för bilderna');
const i = process.argv.indexOf('--bara'), bara = i > 0 ? process.argv[i + 1].split(',') : null;
mkdirSync(out, { recursive: true });
// Kamera [höger, upp, framåt] och blickpunkt i basens mått, och klockslag. Utan kamera: spelarens egen vy.
const VYER = {
  start: { t: 7.6 },
  port: { cam: [-14, 3.2, -112], look: [-42, 3.6, -97], t: 9 },
  hangar: { cam: [-6, 5, -128], look: [-40, 4, -90], t: 15.5 },
  ovan: { cam: [70, 75, -250], look: [-15, 0, -50], t: 10 },
  bord: { cam: [-17, 2.2, -138], look: [-29, 1.6, -122], t: 16.5 },
  brygga: { cam: [47, 3, -138], look: [20, 1, -100], t: 17.5 },
  inne: { cam: [-36, 2.4, -100], look: [-56, 3, -92], t: 12 },
  inflygning: { cam: [4, 38, -470], look: [0, 0, -120], t: 18.2 },
  kvall: { cam: [6, 4, -138], look: [-34, 4, -92], t: 19.9 },
  natt: { t: 22 },
};
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  defaultViewport: mobil ? { width: 844, height: 390, deviceScaleFactor: 2 } : { width: 1440, height: 810 },
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('FEL', String(e)));
  page.on('console', (m) => { if (m.type() === 'error') console.log(m.text()); });
  await page.goto('http://localhost:5195/' + (mobil ? '?mobil=1' : ''), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.VIDA?.streamer.items.size > 0 && (document.getElementById('loading').classList.contains('hidden') || /tryck/i.test(document.getElementById('loadtext').textContent)), { timeout: 60000 });
  if (mobil) await page.mouse.click(422, 330);
  await new Promise((r) => setTimeout(r, 6500));
  await page.screenshot({ path: `${out}/spelstart.png` });
  await page.evaluate(() => {
    const V = window.VIDA; V.env.state.speed = 0; V.chaseUpdate = V.chase.update;
    for (const id of ['help', 'intro', 'place', 'toast', 'score', 'approach', 'guide']) document.getElementById(id).style.display = 'none';
  });
  for (const [namn, v] of Object.entries(VYER)) {
    if (bara && !bara.includes(namn)) continue;
    await page.evaluate(async (v) => {
      const V = window.VIDA, { HOME, fromHome } = await import('/src/world/home.js');
      V.env.state.hour = v.t;
      V.chase.update = v.cam ? () => {
        const p = fromHome(v.cam[0], v.cam[2]), q = fromHome(v.look[0], v.look[2]);
        V.camera.fov = 50; V.camera.updateProjectionMatrix(); V.camera.up.set(0, 1, 0);
        V.camera.position.set(p.x - V.origin.x, HOME.y + v.cam[1], p.z - V.origin.z);
        V.camera.lookAt(q.x - V.origin.x, HOME.y + v.look[1], q.z - V.origin.z);
      } : V.chaseUpdate;
      V.drive(60);
    }, v);
    await page.screenshot({ path: `${out}/${namn}.png` });
  }
  console.log(await page.evaluate(() => { const V = window.VIDA; V.renderer.info.autoReset = false; V.renderer.info.reset(); V.composer.render(); return { ritanrop: V.renderer.info.render.calls, trianglar: V.renderer.info.render.triangles, plan: V.flight.pos.toArray().map(Math.round), krasch: V.flight.crashed }; }));
} finally { await browser.close(); }
