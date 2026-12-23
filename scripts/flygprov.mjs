#!/usr/bin/env node
// Provar tavlan och de fem flygningarna i riktig Chrome och tar bilder. Kräver att dev-servern kör.
// node scripts/flygprov.mjs <mapp> [dator]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const out = process.argv[2], dator = process.argv[3] === 'dator'; mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  defaultViewport: dator ? { width: 1440, height: 860 } : { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true },
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'],
});
const sov = (ms) => new Promise((r) => setTimeout(r, ms));
const krav = (ok, vad) => { console.log(ok ? '✔' : '✖', vad); if (!ok) process.exitCode = 1; };
try {
  const page = await browser.newPage(), fel = [];
  page.on('pageerror', (e) => fel.push(String(e)));
  await page.goto('http://localhost:5195/', { waitUntil: 'domcontentloaded' });
  if (!dator) { await page.waitForFunction(() => /tryck/i.test(document.getElementById('loadtext').textContent), { timeout: 60000 }); await page.touchscreen.tap(422, 340); }
  await page.waitForSelector('#flights-pill.show', { timeout: 60000 }); await sov(1500);
  const foto = (n) => page.screenshot({ path: `${out}/${n}.png` });
  const tryck = async (sel) => { const b = await page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); if (dator) await page.mouse.click(...b); else await page.touchscreen.tap(...b); };
  const program = () => page.evaluate(() => window.VIDA.renderer.info.programs.length), fran = await program();
  const nycklar = () => page.evaluate(() => window.VIDA.renderer.info.programs.map((p) => p.cacheKey));
  const forst = new Set(await nycklar());
  await foto('0-hemma');
  await tryck('#flights-pill button'); await sov(600);
  krav(await page.$eval('#board', (e) => e.classList.contains('open')), 'tavlan öppnas'); await foto('1-tavla');
  const spill = await page.$$eval('#board .card', (c) => c.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().bottom > innerHeight).length); krav(!spill, `${spill} kort som inte får plats`);
  const slut = { floden: 49, valven: 128, posten: 190, ytan: 47.2, tyst: 38 };
  for (const id of Object.keys(slut)) {
    if (!await page.$eval('#board', (e) => e.classList.contains('open'))) await page.evaluate(() => window.VIDA.tours.open());
    await sov(300); await tryck(`#board [data-f="${id}"]`);
    await page.waitForFunction((i) => window.VIDA.tours.run?.def.id === i, { timeout: 30000 }, id);
    if (id === 'posten') { await sov(1600); await foto('2-posten-start'); }
    // Ställ planet en bit från första målet, så att ringen och pekaren syns på bilden
    if (id !== 'tyst') await page.evaluate(async () => { const V = window.VIDA, g = V.tours.run.goal, d = g.dir || [0, -1], s = g.arch ? -1 : 1; await V.teleport(g.x - d[0] * 320 * s, g.z - d[1] * 320 * s, 30, Math.atan2(-d[0] * s, -d[1] * s), 45); V.flight.pos.y = g.y + 8; });
    await sov(2200); await foto(`2-${id}`);
    const bar = await page.$eval('#flight', (e) => e.classList.contains('show') && e.innerText.replace(/\s+/g, ' ')); krav(!!bar, `${id}: ${bar}`);
    if (id === 'floden') { await sov(5500); await foto('2-floden-rival'); krav(await page.evaluate(() => window.VIDA.tours.run?.next > 0), 'första ringen räknas'); }
    if (id === 'posten') { await sov(4500); krav(await page.evaluate(() => window.VIDA.tours.run?.next === 1), 'posten släpps över torget'); await foto('2-posten-slappt'); }
    if (id === 'tyst') krav(await page.evaluate(() => window.VIDA.flight.throttle === 0), 'motorn är av');
    await page.evaluate((v) => { const r = window.VIDA.tours.run; r.end(v); }, slut[id]);
    await page.waitForSelector('#result.show', { timeout: 5000 }); await sov(900); await foto(`3-${id}-klar`);
    const nu = await program(); if (nu !== fran) console.log(`  efter ${id}: ${nu} material`);
  }
  // Klipp ett träd: inget nytt material får behöva förberedas mitt i flygningen
  const klipp = await page.evaluate(async () => { const V = window.VIDA, t = [...V.treeClip.sets.values()].flatMap((s) => s.trees).find((q) => !q.broken); if (!t) return false; V.treeClip.clip(t, V.flight); await new Promise((r) => setTimeout(r, 400)); return true; });
  const nya = (await nycklar()).filter((k) => !forst.has(k));
  if (nya.length) console.log(await page.evaluate((nya) => { const V = window.VIDA, ut = []; V.scene.traverse((o) => { for (const m of [o.material].flat()) { const p = m && V.renderer.properties.get(m).programs; if (p) for (const k of p.keys()) if (nya.some((n) => n === k || n.includes(k))) ut.push([m.type, m.name, o.name, o.geometry?.type, o.isInstancedMesh ? 'inst' : '', o.visible, m.transparent, '#' + m.color?.getHexString?.()].join(' ')); } }); return [...new Set(ut)].slice(0, 12).join('\n'); }, nya), '\n', nya.map((k) => k.slice(0, 40) + ' … ' + k.slice(-160)).join('\n'));
  const till = await program(); krav(klipp && till - fran <= (dator ? 1 : 0), `material förberedda från start (${fran}, efteråt ${till})`);
  await page.evaluate(() => window.VIDA.tours.open()); await sov(600); await foto('4-tavla-medaljer');
  console.log(JSON.stringify(await page.evaluate(() => window.VIDA.discovery.save.flights)));
  krav(!fel.length, fel.length ? fel.join('\n') : 'inga fel i sidan');
} finally { await browser.close(); }
