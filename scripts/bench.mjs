#!/usr/bin/env node
// Prestandaprov i riktig Chrome med grafikkort: flyger genom ravinen i varje stil
// och mäter bildtiden. Kräver att dev-servern kör (npm run dev).
//
//   npm run bench -- [--stilar a,b,c] [--seconds 15] [--url http://localhost:5195/]
import puppeteer from 'puppeteer-core';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : fallback;
};
const stilar = arg('stilar', 'a,b,c').split(',');
const seconds = Number(arg('seconds', 15));
const url = arg('url', 'http://localhost:5195/');
const chrome = arg('chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');

const browser = await puppeteer.launch({
  executablePath: chrome, headless: false,
  defaultViewport: { width: 1440, height: 860 },
  args: ['--window-size=1440,960', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
const rows = [];
try {
  for (const stil of stilar) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${url}?stil=${stil}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.VIDA && document.getElementById('loading').classList.contains('hidden'), { timeout: 60000 });
    const res = await page.evaluate(async (seconds) => {
      const V = window.VIDA;
      // Flyg längs floden på 60 m/s, lågt i ravinen, i realtid
      const z0 = -1500, rx = V.riverX;
      V.place(rx(z0), z0, 30, Math.atan2(-(rx(z0 - 10) - rx(z0)), 10), 60, 0.8);
      V.env.state.hour = 17.15;
      const times = [];
      let last = performance.now();
      const t0 = last;
      await new Promise((done) => {
        requestAnimationFrame(function f(now) {
          times.push(now - last); last = now;
          // Håll planet över floden: följ floden kinematiskt
          const p = V.flight.pos; const z = p.z - 1; const x = rx(z);
          V.flight.pos.x += (x - p.x) * 0.05;
          if (now - t0 < seconds * 1000) requestAnimationFrame(f); else done();
        });
      });
      times.sort((a, b) => a - b);
      const n = times.length;
      return { frames: n, fps: Math.round(n / seconds), p50: +times[n >> 1].toFixed(1), p95: +times[Math.floor(n * 0.95)].toFixed(1), worst: +times[n - 1].toFixed(1) };
    }, seconds);
    rows.push({ stil, ...res, fel: errors.length });
    await page.close();
  }
} finally {
  await browser.close();
}
console.table(rows);
