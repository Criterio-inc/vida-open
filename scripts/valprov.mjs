// Provar inställningarna: rutan, inverterad styrspak, flyg fritt, flyghjälp och att valen sparas.
//   node scripts/valprov.mjs <mapp> [dator]
import puppeteer from 'puppeteer-core';
const [ut, vad] = process.argv.slice(2), dator = vad === 'dator', fel = [];
const krav = (ok, t) => { console.log(ok ? '✔' : '✖', t); if (!ok) process.exitCode = 1; };
const sov = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] });
const p = await b.newPage(); p.on('pageerror', (e) => fel.push(e.message));
await p.setViewport(dator ? { width: 1280, height: 760 } : { width: 750, height: 375, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true });
const in_ = async () => {
  await p.goto('http://localhost:5195/' + (dator ? '' : '?mobil=1'), { waitUntil: 'domcontentloaded' });
  if (!dator) { await p.waitForFunction(() => /tryck/i.test(document.getElementById('loadtext').textContent), { timeout: 60000 }); await p.evaluate(() => document.getElementById('loadtext').click()); }
  await p.waitForFunction(() => window.VIDA?.tours && !document.querySelector('#loading:not(.gone, .hidden, [style*="opacity: 0"])') || window.VIDA?.settings?.on.canOpen(), { timeout: 60000 }); await sov(2500);
};
const las = () => p.evaluate(() => { const V = window.VIDA, i = V.settings; return { ...i.val, open: i.open, pitch: V.input.pitch, assist: V.flight.assist, pool: V.rings.pool.visible, pill: document.getElementById('flights-pill').classList.contains('show'), poang: V.discovery.save.score }; });
const val = (id) => p.evaluate((id) => document.querySelector(`#settings [data-s="${id}"]`).click(), id);
const oppna = async () => { if (dator) await p.keyboard.press('KeyO'); else { const r = await p.evaluate(() => { const q = document.querySelector('[data-k="Settings"]').getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2]; }); await p.touchscreen.tap(...r); } await sov(500); };
const stang = async () => { await p.evaluate(() => document.querySelector('#settings .shut').click()); await sov(450); };
// Spaken: nedåt på telefonen, pil ned på datorn
const ned = async () => { let v; if (dator) { await p.keyboard.down('ArrowDown'); await sov(500); v = (await las()).pitch; await p.keyboard.up('ArrowDown'); } else { const t = await p.touchscreen.touchStart(150, 240); await p.touchscreen.touchMove(150, 295); await sov(500); v = (await las()).pitch; await p.touchscreen.touchEnd(); } await sov(500); return v; };
try {
  await in_();
  const fore = await ned(); krav(dator ? fore > 0.5 : fore < -0.5, `spaken nedåt från början: ${fore.toFixed(2)}`);
  let l = await las(); krav(l.pool && l.pill, 'ringar och knappen Flygningar syns från början'); krav(l.assist === !dator, 'flyghjälp bara på telefonen');
  await oppna(); krav((await las()).open, 'rutan öppnas'); await p.screenshot({ path: `${ut}/val-${dator ? 'dator' : 'mobil'}.png` });
  const m = await p.evaluate(() => { const s = document.querySelector('#settings .sheet'), r = s.getBoundingClientRect(); return { in: r.top >= 0 && r.bottom <= innerHeight, scroll: s.scrollHeight - s.clientHeight }; });
  krav(m.in && m.scroll <= 1, 'allt får plats utan att rulla');
  await val('invert'); await val('free'); await val('assist'); await sov(300); await p.screenshot({ path: `${ut}/val2-${dator ? 'dator' : 'mobil'}.png` }); await stang();
  const efter = await ned(); krav(Math.sign(efter) === -Math.sign(fore) && Math.abs(efter) > 0.5, `inverterad: ${efter.toFixed(2)}`);
  await p.evaluate(() => window.VIDA.award(100, 'prov')); await sov(300);
  const f = await las(); krav(!f.pool && !f.pill && f.poang === l.poang, 'flyg fritt: inga ringar, ingen knapp, inga poäng'); krav(f.assist === dator, 'flyghjälpen växlar');
  await p.evaluate(() => window.VIDA.tours.open()); krav(!(await p.evaluate(() => window.VIDA.tours.board.open)), 'tavlan öppnas inte i flyg fritt'); await sov(400); await p.screenshot({ path: `${ut}/fritt-${dator ? 'dator' : 'mobil'}.png` });
  await in_(); l = await las(); krav(l.invert && l.free && l.assist === dator && !l.pool, 'valen finns kvar efter omstart');
  await val('free'); await sov(500); krav((await las()).pool, 'ringarna kommer tillbaka');
} catch (e) { krav(false, e.message); }
krav(!fel.length, `inga fel i sidan ${fel.slice(0, 2)}`); await b.close();
