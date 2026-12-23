#!/usr/bin/env node
// Fotar planet i riktig Chrome: närbild, bakifrån, på marken, i cockpit och med fulla roderutslag.
// Kräver att dev-servern kör. node scripts/planprov.mjs <mapp> [--mobil]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const out = process.argv[2], mobil = process.argv.includes('--mobil');
if (!out) throw new Error('Ange en mapp för bilderna');
mkdirSync(out, { recursive: true });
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
  await page.waitForFunction(() => window.VIDA?.streamer.items.size > 0 && (document.getElementById('loading').classList.contains('hidden') || /tryck|starta/i.test(document.getElementById('loading').innerText)), { timeout: 60000 });
  if (mobil) { await page.mouse.click(422, 195); await new Promise((r) => setTimeout(r, 1500)); }
  const foto = (name) => page.screenshot({ path: `${out}/${name}.png` });
  const orbit = (yaw, pitch, dist) => page.evaluate((yaw, pitch, dist) => {
    const V = window.VIDA, e = V.flight.quat, h = Math.atan2(2 * (e.w * e.y + e.x * e.z), 1 - 2 * (e.y * e.y + e.x * e.x));
    if (!V.photo.active) V.photo.enter(V.flight, V.chase);
    V.photo.yaw = h + yaw; V.photo.pitch = pitch; V.photo.dist = dist;
    document.body.classList.remove('photo'); V.drive(2);
  }, yaw, pitch, dist);
  await page.evaluate(async () => { await window.VIDA.shot(16.2); window.VIDA.drive(120); });
  console.log(await page.evaluate(() => {
    const V = window.VIDA; let n = 0;
    V.scene.traverse((o) => { if (o.isMesh && o.name === 'plan') n++; });
    return { planDelar: n };
  }));
  await foto('bakifran');
  if (!mobil) {
    await orbit(2.45, 0.2, 11); await foto('narbild');
    // Höger, nos upp och sidroder höger samtidigt
    await page.evaluate(() => {
      const V = window.VIDA; V.photo.exit();
      for (const k of ['ArrowRight', 'ArrowDown', 'KeyX']) V.key(k);
      V.drive(60);
    });
    await orbit(0.5, 0.5, 9); await foto('roder');
    await page.evaluate(async () => {
      const V = window.VIDA; V.input.down.clear(); V.photo.exit(); V.cruise = null;
      const z = -2300, x = V.riverX(z) + 70;
      await V.teleport(x, z, 0, 0.3, 0, 0); V.drive(240);
    });
    await orbit(1.45, 0.08, 11); await foto('mark');
    await page.evaluate(async () => { const V = window.VIDA; V.photo.exit(); await V.shot(16.2); V.chase.mode = 2; V.drive(5); });
    await foto('cockpit');
  }
} finally { await browser.close(); }
