#!/usr/bin/env node
// Trycker på varje knapp på telefonen med riktiga fingertryck, med telefonens marginaler påslagna.
// "fel" är måtten iOS ibland ger: stående lägets marginaler fast telefonen ligger ned.
//   node scripts/pekprov.mjs <mapp> [adress]
import puppeteer from 'puppeteer-core';
const [ut, adress = 'http://localhost:5195/'] = process.argv.slice(2);
if (!ut) { console.error('Ange en mapp för bilderna'); process.exit(1); }
const sov = (ms) => new Promise((r) => setTimeout(r, ms));
const MATT = { liggande: { top: 0, left: 62, right: 62, bottom: 21 }, fel: { top: 62, left: 0, right: 0, bottom: 34 } };
let trasigt = 0;
const igang = [];
// Egen tidsgräns: avbryts provet utifrån blir webbläsarna kvar och belastar datorn
setTimeout(() => { console.log('✖ provet hann inte klart'); igang.forEach((b) => b.process().kill('SIGKILL')); process.exit(1); }, 85000);
await Promise.all(Object.entries(MATT).map(async ([namn, insets]) => {
  const krav = (ok, t) => { console.log(ok ? '✔' : '✖', `${namn}: ${t}`); if (!ok) trasigt++; };
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] });
  igang.push(b);
  try {
    const p = await b.newPage(); p.on('pageerror', (e) => krav(false, e.message));
    await p.setViewport({ width: 874, height: 402, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true });
    await (await p.createCDPSession()).send('Emulation.setSafeAreaInsetsOverride', { insets });
    await p.goto(adress + '?mobil=1', { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => /tryck/i.test(document.getElementById('loadtext').textContent), { timeout: 60000 });
    await p.touchscreen.tap(437, 340);
    await p.waitForFunction(() => window.VIDA?.settings.on.canOpen(), { timeout: 20000 }); await sov(2500);
    await p.screenshot({ path: `${ut}/pek-${namn}.png` });
    // Mitten av knappen, nedre kanten och övre kanten ska alla träffa knappen själv
    const tack = await p.evaluate(() => [...document.querySelectorAll('#touch .bar button, #flights-pill.show button, #touch .brake')].filter((e) => {
      const r = e.getBoundingClientRect();
      return ![.15, .5, .85].every((k) => e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height * k)));
    }).map((e) => e.ariaLabel || e.textContent));
    krav(!tack.length, `inget ligger över knapparna ${tack}`);
    const tryck = async (val) => { const r = await p.$eval(val, (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); await p.touchscreen.tap(...r); await sov(700); };
    const knapp = (k) => tryck(`#touch [data-k="${k}"]`), las = (f) => p.evaluate(f);
    // Väntar tills läget stämmer, så att en belastad dator inte ger falska fel
    const blir = (f, ...a) => p.waitForFunction(f, { timeout: 6000, polling: 100 }, ...a).then(() => true, () => false);
    await knapp('Settings'); krav(await blir(() => VIDA.settings.open), 'inställningarna öppnas');
    if (await las(() => VIDA.settings.open)) { await tryck('#settings .shut'); krav(await blir(() => !VIDA.settings.open), 'och stängs'); }
    await knapp('KeyK'); const karta = await blir(() => VIDA.gameMap.open); krav(karta, 'kartan öppnas');
    if (karta) { await tryck('#map .close'); krav(await blir(() => !VIDA.gameMap.open), 'och stängs'); }
    const fore = await las(() => VIDA.chase.mode); await knapp('KeyC'); krav(await blir((f) => VIDA.chase.mode !== f, fore), 'kameran byts');
    await knapp('KeyF'); krav(await blir(() => VIDA.photo.active), 'fotoläget startar'); await knapp('KeyF'); krav(await blir(() => !VIDA.photo.active), 'och stängs');
    const hud = () => las(() => document.getElementById('hud').className + getComputedStyle(document.getElementById('hud')).opacity);
    const h = await hud(); await knapp('Tab'); await sov(600); krav(await hud() !== h, 'instrumenten växlar');
    await knapp('Escape'); krav(await blir(() => /paus/i.test(document.getElementById('toast').textContent)), 'pausen slår till'); await knapp('Escape'); krav(await blir(() => /vidare/i.test(document.getElementById('toast').textContent)), 'och släpper');
    if (await p.$('#flights-pill.show')) { await tryck('#flights-pill button'); krav(await blir(() => VIDA.tours.board.open), 'flygningarna öppnas'); await sov(400); await p.screenshot({ path: `${ut}/pek-${namn}-tavla.png` }); const ute = await las(() => [...document.querySelectorAll('#board .card')].filter((c) => c.scrollHeight > c.clientHeight + 1 || c.getBoundingClientRect().bottom > innerHeight).length); krav(!ute, `${ute} kort som inte får plats`); await tryck('#board .shut'); }
    else krav(false, 'knappen Flygningar syns hemma');
  } catch (e) { krav(false, e.message); } finally { b.process().kill('SIGKILL'); }
}));
process.exit(trasigt ? 1 : 0);
