// Det som gör Vidvinge till en app på telefonen: skärmen hålls tänd under flygningen,
// och spelet pausar och tystnar när man lämnar det.
const invoke = (cmd, args) => window.__TAURI_INTERNALS__?.invoke(cmd, args).catch(() => {});
let lock = null;

export function keepAwake(on) {
  if (window.__TAURI_INTERNALS__) { invoke('keep_awake', { on }); return; }
  if (!on) { lock?.release().catch(() => {}); lock = null; return; }
  navigator.wakeLock?.request('screen').then((l) => { lock = l; }, () => {});
}

export function installPhone({ sound, pause, flush, playing }) {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      flush();
      if (playing()) pause();
      sound.ctx?.suspend();
    } else sound.ctx?.resume();
  });
  // iOS kan avbryta ljudet (samtal, Siri). Nästa tryck väcker det igen.
  addEventListener('pointerup', () => { if (sound.ctx && sound.ctx.state !== 'running') sound.ctx.resume(); });
}
