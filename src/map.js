// Kartan: ett pergament som ritas ur samma höjd- och biomfunktioner som världen.
// Visar orter, valv (funna och anade), landningsplatser, spåret och en loggbok.
import { height, biomeWeights, oceanMask, WATER_LEVEL } from './world/heightfield.js';
import { sitesNear } from './world/towns.js';
import { archesNear } from './world/arches.js';
import { townName } from './names.js';
import { HOME } from './world/home.js';

const N = 200; // rastrets upplösning

const BIOME_RGB = {
  desert: [214, 160, 112], dunes: [226, 186, 132], steppe: [196, 186, 128],
  forest: [128, 150, 104], mountain: [168, 160, 150],
};

export class GameMap {
  constructor(el, goHome) {
    this.el = el;
    this.canvas = el.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    el.querySelector('.home').addEventListener('click', (e) => { e.stopPropagation(); if (!this.justOpened) goHome(); });
    this.open = false;
    this.center = { x: 0, z: 0 };
    this.span = 24000; // meter över kartans bredd
    this.raster = null;
    this.rasterKey = '';
    this.job = null;
  }

  // Trycket som öppnade kartan på telefonen når också det som ligger under fingret
  get justOpened() { return performance.now() - this.openedAt < 450; }

  show(focus) {
    this.open = true;
    this.openedAt = performance.now();
    this.center = { x: focus.x, z: focus.z };
    this.el.classList.add('open');
    this.resize();
  }
  hide() { this.open = false; this.el.classList.remove('open'); }

  resize() {
    const r = this.el.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio);
    this.canvas.width = r.width * dpr; this.canvas.height = r.height * dpr;
    this.dpr = dpr;
  }

  // Rita rastret i omgångar så att inget hackar
  ensureRaster() {
    const key = `${Math.round(this.center.x / 500)}:${Math.round(this.center.z / 500)}:${this.span}`;
    if (key === this.rasterKey && this.raster) return;
    if (this.job && this.job.key === key) return;
    const img = new ImageData(N, N);
    const x0 = this.center.x - this.span / 2, z0 = this.center.z - this.span / 2;
    const step = this.span / N;
    const H = new Float32Array(N * N);
    this.job = { key, img, row: 0, x0, z0, step, H };
  }

  work(budget = 8) {
    const j = this.job;
    if (!j) return;
    const t0 = performance.now();
    const w = {};
    while (j.row < N && performance.now() - t0 < budget) {
      const r = j.row++;
      for (let c = 0; c < N; c++) {
        const x = j.x0 + (c + 0.5) * j.step, z = j.z0 + (r + 0.5) * j.step;
        j.H[r * N + c] = height(x, z);
      }
    }
    if (j.row < N) return;
    // Färg: biom, skuggning från nordväst, vatten och höjdkurvor
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const x = j.x0 + (c + 0.5) * j.step, z = j.z0 + (r + 0.5) * j.step;
        const h = j.H[r * N + c];
        let rgb;
        if (h < WATER_LEVEL) {
          const deep = Math.min(1, (WATER_LEVEL - h) / 25);
          rgb = [150 - 40 * deep, 186 - 30 * deep, 190 - 10 * deep];
          if (oceanMask(x, z) < 0.3) rgb = [140, 180, 184];
        } else {
          biomeWeights(x, z, w);
          rgb = [0, 0, 0];
          for (const b in BIOME_RGB) { const k = w[b]; rgb[0] += BIOME_RGB[b][0] * k; rgb[1] += BIOME_RGB[b][1] * k; rgb[2] += BIOME_RGB[b][2] * k; }
          if (h > 650) { const s = Math.min(1, (h - 650) / 200); rgb = rgb.map((v) => v + (244 - v) * s * 0.8); }
          const hl = j.H[r * N + Math.max(0, c - 1)], hu = j.H[Math.max(0, r - 1) * N + c];
          const shade = Math.max(-0.35, Math.min(0.35, ((h - hl) + (h - hu)) / j.step * 0.9));
          rgb = rgb.map((v) => v * (1 + shade));
          // Höjdkurva var 100:e meter
          if (Math.floor(h / 100) !== Math.floor(hl / 100) || Math.floor(h / 100) !== Math.floor(hu / 100)) rgb = rgb.map((v) => v * 0.82);
        }
        // Pergamentton
        const o = (r * N + c) * 4;
        j.img.data[o] = rgb[0] * 0.85 + 239 * 0.15;
        j.img.data[o + 1] = rgb[1] * 0.85 + 228 * 0.15;
        j.img.data[o + 2] = rgb[2] * 0.85 + 205 * 0.15;
        j.img.data[o + 3] = 255;
      }
    }
    const cv = document.createElement('canvas');
    cv.width = N; cv.height = N;
    cv.getContext('2d').putImageData(j.img, 0, 0);
    this.raster = { canvas: cv, x0: j.x0, z0: j.z0, span: this.span };
    this.rasterKey = j.key;
    this.job = null;
  }

  update(dt, input, plane, save) {
    if (!this.open) return;
    const pan = this.span * 0.5 * dt;
    if (input.has('ArrowLeft')) this.center.x -= pan;
    if (input.has('ArrowRight')) this.center.x += pan;
    if (input.has('ArrowUp')) this.center.z -= pan;
    if (input.has('ArrowDown')) this.center.z += pan;
    if (input.took('ShiftLeft') || input.took('ShiftRight')) this.span = Math.max(6000, this.span / 1.6);
    if (input.took('ControlLeft') || input.took('ControlRight')) this.span = Math.min(90000, this.span * 1.6);
    if (input.took('KeyC')) this.center = { x: plane.pos.x, z: plane.pos.z };
    this.ensureRaster();
    this.work();
    this.draw(plane, save);
  }

  draw(plane, save) {
    const ctx = this.ctx, W = this.canvas.width, Hh = this.canvas.height, dpr = this.dpr;
    const size = Math.min(W, Hh) * 0.86;
    const ox = (W - size) / 2, oy = (Hh - size) / 2;
    const toS = (x, z) => [ox + ((x - this.center.x) / this.span + 0.5) * size, oy + ((z - this.center.z) / this.span + 0.5) * size];
    ctx.clearRect(0, 0, W, Hh);
    ctx.save();
    // Papperet
    ctx.fillStyle = '#efe4cc';
    ctx.shadowColor = 'rgba(60,40,20,.35)'; ctx.shadowBlur = 40 * dpr;
    ctx.fillRect(ox - 18 * dpr, oy - 18 * dpr, size + 36 * dpr, size + 36 * dpr);
    ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.rect(ox, oy, size, size); ctx.clip();
    if (this.raster) {
      const r = this.raster;
      const [sx, sy] = toS(r.x0, r.z0);
      const s = (r.span / this.span) * size;
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = this.job ? 0.6 : 1;
      ctx.drawImage(r.canvas, sx, sy, s, s);
      ctx.globalAlpha = 1;
    }
    // Spåret
    ctx.strokeStyle = 'rgba(120, 40, 30, .55)'; ctx.lineWidth = 1.6 * dpr; ctx.setLineDash([4 * dpr, 4 * dpr]);
    ctx.beginPath();
    let prev = null;
    for (const [x, z] of save.trail) {
      const [sx, sy] = toS(x, z);
      if (prev && Math.hypot(prev[0] - x, prev[1] - z) < 600) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
      prev = [x, z];
    }
    ctx.stroke(); ctx.setLineDash([]);

    const font = (px, w = 400) => `${w} ${px * dpr}px "Avenir Next", "Helvetica Neue", sans-serif`;
    ctx.textAlign = 'center';
    // Orter
    for (const s of sitesNear(this.center.x, this.center.z, this.span * 0.75)) {
      const [sx, sy] = toS(s.x, s.z);
      const visited = !!save.towns[s.id];
      ctx.fillStyle = visited ? '#4a2e22' : 'rgba(74,46,34,.55)';
      const r = (s.kind === 'city' ? 4.5 : s.kind === 'town' ? 3.4 : 2.4) * dpr;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
      if (visited || this.span < 40000) {
        ctx.font = font(s.kind === 'city' ? 13 : 11, visited ? 600 : 400);
        ctx.fillText(townName(s).name, sx, sy - 8 * dpr);
      }
    }
    // Hemmabasen: ett litet hus i planets röda
    {
      const [sx, sy] = toS(HOME.x, HOME.z), k = 7 * dpr;
      ctx.fillStyle = '#c4302a'; ctx.strokeStyle = '#fff7ec'; ctx.lineWidth = 1.6 * dpr; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(sx - k, sy + k * 0.8); ctx.lineTo(sx - k, sy - k * 0.1); ctx.lineTo(sx, sy - k); ctx.lineTo(sx + k, sy - k * 0.1); ctx.lineTo(sx + k, sy + k * 0.8); ctx.closePath();
      ctx.stroke(); ctx.fill();
      ctx.fillStyle = '#8c231e'; ctx.font = font(12, 600); ctx.fillText('Hemmabasen', sx, sy - 12 * dpr);
    }
    // Valv: funna med namn, anade som ett svagt frågetecken
    for (const a of archesNear(this.center.x, this.center.z, this.span * 0.75)) {
      const [sx, sy] = toS(a.x, a.z);
      const found = !!save.arches[a.id];
      ctx.strokeStyle = found ? '#a8611c' : 'rgba(120, 90, 60, .45)';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.arc(sx, sy + 3 * dpr, 6 * dpr, Math.PI, 0); ctx.stroke();
      if (found) { ctx.fillStyle = '#7a4414'; ctx.font = font(10, 500); ctx.fillText(a.name, sx, sy + 16 * dpr); }
      else if (Math.hypot(a.x - plane.pos.x, a.z - plane.pos.z) < 6000) { ctx.fillStyle = 'rgba(120,90,60,.6)'; ctx.font = font(10); ctx.fillText('?', sx, sy - 6 * dpr); }
    }
    // Landningsplatser
    for (const p of save.pins) {
      const [sx, sy] = toS(p.x, p.z);
      ctx.strokeStyle = '#3b2a20'; ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 12 * dpr); ctx.stroke();
      ctx.fillStyle = '#d0542a';
      ctx.beginPath(); ctx.moveTo(sx, sy - 12 * dpr); ctx.lineTo(sx + 8 * dpr, sy - 9 * dpr); ctx.lineTo(sx, sy - 6 * dpr); ctx.fill();
    }
    // Planet
    const [px, py] = toS(plane.pos.x, plane.pos.z);
    const fx = -2 * (plane.quat.x * plane.quat.z + plane.quat.w * plane.quat.y);
    const fz = -(1 - 2 * (plane.quat.x * plane.quat.x + plane.quat.y * plane.quat.y));
    const ang = Math.atan2(fz, fx);
    ctx.save(); ctx.translate(px, py); ctx.rotate(ang + Math.PI / 2);
    ctx.fillStyle = '#c62e26'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath(); ctx.moveTo(0, -9 * dpr); ctx.lineTo(6 * dpr, 7 * dpr); ctx.lineTo(0, 3 * dpr); ctx.lineTo(-6 * dpr, 7 * dpr); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.restore();

    // Ram, väderstreck, skala och loggbok
    ctx.strokeStyle = '#5a3e2c'; ctx.lineWidth = 1.5 * dpr; ctx.strokeRect(ox, oy, size, size);
    ctx.fillStyle = '#5a3e2c'; ctx.font = font(13, 600); ctx.textAlign = 'center';
    ctx.fillText('N', ox + size - 22 * dpr, oy + 26 * dpr);
    ctx.beginPath(); ctx.moveTo(ox + size - 22 * dpr, oy + 32 * dpr); ctx.lineTo(ox + size - 26 * dpr, oy + 46 * dpr); ctx.lineTo(ox + size - 18 * dpr, oy + 46 * dpr); ctx.fill();
    const km = this.span > 30000 ? 10 : this.span > 12000 ? 5 : 2;
    const bar = (km * 1000 / this.span) * size;
    ctx.fillRect(ox + 20 * dpr, oy + size - 24 * dpr, bar, 3 * dpr);
    ctx.textAlign = 'left'; ctx.font = font(11);
    ctx.fillText(`${km} km`, ox + 20 * dpr, oy + size - 30 * dpr);

    ctx.textAlign = 'center'; ctx.fillStyle = '#4a2e22';
    ctx.font = font(26, 200);
    ctx.fillText('V I D A', W / 2, oy - 34 * dpr);
    ctx.font = font(12, 500);
    const nA = Object.keys(save.arches).length, nP = save.pins.length, nT = Object.keys(save.towns).length;
    ctx.fillText(`${nA} valv  ·  ${Object.keys(save.courses || {}).length} ringbanor  ·  ${nP} landningsplatser  ·  ${nT} orter  ·  ${Object.values(save.flights || {}).filter((f) => f.medal).length} medaljer  ·  ${Math.round(save.km)} km  ·  ${(save.score || 0).toLocaleString('sv-SE')} poäng`, W / 2, oy + size + 34 * dpr);
    ctx.font = font(11); ctx.fillStyle = 'rgba(74,46,34,.7)';
    ctx.fillText('pilar flytta  ·  Shift / Ctrl zooma  ·  C centrera  ·  klicka, K eller Esc stänger', W / 2, oy + size + 54 * dpr);
  }
}
