#!/usr/bin/env node
// Spelar en hel tur i riktig Chrome med telefonens mått och pekskärm: gas, start, karta och hem.
// Kräver att dev-servern kör. node scripts/provtur.mjs <mapp>
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  defaultViewport: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true },
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'],
});
const sov = (ms) => new Promise((r) => setTimeout(r, ms));
const krav = (ok, vad) => { console.log(ok ? '✔' : '✖', vad); if (!ok) process.exitCode = 1; };
try {
  const page = await browser.newPage(), fel = [];
  page.on('pageerror', (e) => fel.push(String(e)));
  await page.goto('http://localhost:5195/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => /tryck/i.test(document.getElementById('loadtext').textContent), { timeout: 60000 });
  await page.touchscreen.tap(422, 340); await sov(4200);
  const lage = () => page.evaluate(() => { const V = window.VIDA, p = V.flight.pos; return { x: p.x, z: p.z, agl: V.flight.agl, gas: V.flight.throttle, mark: V.flight.onGround, krasch: V.flight.crashed, guide: document.getElementById('guide').className ? document.getElementById('guide').textContent : '', starter: V.discovery.save.takeoffs }; });
  const foto = (n) => page.screenshot({ path: `${out}/${n}.png` });
  let l = await lage(); krav(l.mark && l.guide === 'Dra upp gasen', `står parkerat, hjälptext "${l.guide}"`); await foto('1-start');
  const hem = { x: l.x, z: l.z };
  // Gasen: dra tummen uppåt
  const r = await page.$eval('#touch .throttle', (e) => { const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y0: b.bottom - 8, y1: b.top + 2 }; });
  await page.touchscreen.touchStart(r.x, r.y0); for (let i = 1; i <= 8; i++) await page.touchscreen.touchMove(r.x, r.y0 + (r.y1 - r.y0) * i / 8); await page.touchscreen.touchEnd();
  await page.waitForFunction(() => window.VIDA.flight.agl > 3 || window.VIDA.flight.crashed, { timeout: 25000 });
  krav(!(await lage()).krasch, 'planet lyfte själv med gasen i'); await foto('2-lyfter');
  // Lyft: vänster tumme uppåt
  await page.touchscreen.touchStart(200, 300); for (let i = 1; i <= 5; i++) await page.touchscreen.touchMove(200, 300 - i * 9);
  await page.waitForFunction(() => window.VIDA.flight.agl > 20 || window.VIDA.flight.crashed, { timeout: 20000 });
  await page.touchscreen.touchEnd(); await sov(1200);
  l = await lage(); krav(!l.krasch && !l.mark && l.starter === 1, `i luften på ${Math.round(l.agl)} m`); await foto('3-luften');
  // Långt bort, sedan hem via kartan
  await page.evaluate(async () => { await window.VIDA.teleport(9000, 5000, 300, 0, 50); });
  await page.touchscreen.tap(...await page.$eval('#touch [data-k="KeyK"]', (e) => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }));
  await sov(2500); await foto('4-karta');
  krav(await page.evaluate(() => window.VIDA.gameMap.open && window.VIDA.flight.pos.x > 5000), 'kartan står öppen och planet är kvar långt bort');
  await page.touchscreen.tap(...await page.$eval('#map .home', (e) => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }));
  await page.waitForFunction((h) => Math.hypot(window.VIDA.flight.pos.x - h.x, window.VIDA.flight.pos.z - h.z) < 3 && document.getElementById('fade').style.opacity === '0', { timeout: 30000 }, hem);
  await sov(1800); l = await lage(); krav(l.mark && l.gas < 0.02 && Math.hypot(l.x - hem.x, l.z - hem.z) < 1, `hemma igen, gasen på ${l.gas.toFixed(2)}`); await foto('5-hemma');
  const smala = await page.$$eval('#touch .bar button', (b) => b.map((e) => e.getBoundingClientRect().width)); krav(smala.every((w) => w >= 44), `knapparna är ${Math.min(...smala)} px breda`);
  krav(!fel.length, fel.length ? fel.join('\n') : 'inga fel i sidan');
} finally { await browser.close(); }
