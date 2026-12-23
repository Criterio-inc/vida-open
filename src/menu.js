// Kantmenyn: en smal list i vänsterkanten som glider ut när muspekaren når den
// och stängs när pekaren lämnar. Paus, karta, fotoläge, kontroller och avsluta.
// Medan menyn är framme visas också hjälpraden från starten (se style.css).
const ICON = {
  pause: '<rect x="6" y="4.5" width="4" height="15" rx="1.2"/><rect x="14" y="4.5" width="4" height="15" rx="1.2"/>',
  play: '<path d="M7 4.8v14.4a.8.8 0 0 0 1.2.7l11.4-7.2a.8.8 0 0 0 0-1.4L8.2 4.1A.8.8 0 0 0 7 4.8z"/>',
  map: '<path d="M3.5 6.5 9 4l6 2.5 5.5-2.5v13.5L15 20l-6-2.5L3.5 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
  home: '<path d="M3.5 19.5v-7a8.5 8.5 0 0 1 17 0v7M7.5 19.5v-6h9v6M2.5 19.5h19"/>',
  medal: '<circle cx="12" cy="15" r="5.5"/><path d="M8.7 10.6 5.5 3.5h13l-3.2 7.1M12 12.8v4.4"/>',
  camera: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.5-2h5L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="12.8" r="3.4"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  keys: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M7.5 14h9"/>',
  exit: '<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M10 16.5 5.5 12 10 7.5M5.5 12H15"/>',
};
const svg = (name, fill = false) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;

const CONTROLS = [
  ['Flyga', [['↑ ↓', 'nosen ner och upp'], ['← →', 'rolla'], ['Z X', 'sidroder'], ['Shift / Ctrl', 'mer och mindre gas'], ['Mellanslag', 'broms på marken']]],
  ['Landa', 'Dra av gasen och kom in under 160 km/h med plana vingar och nosen i våg. Bromsa med mellanslag när hjulen har tagit mark.'],
  ['Kamera och vy', [['C', 'byt kamera'], ['Tab', 'instrument'], ['F', 'fotoläge'], ['K', 'karta'], ['B', 'till hemmabasen'], ['G', 'flygningarna med medaljer']]],
  ['Värld', [['T', 'spola fram en timme'], ['Y', 'byt väder'], ['R', 'backa fem sekunder']]],
  ['Ljud och övrigt', [['M', 'allt ljud av och på'], ['U', 'musik'], ['V', 'variometer'], ['I', 'invertera styrspaken'], ['O', 'inställningar'], ['H', 'hjälpraden'], ['Esc', 'paus']]],
];
const groupHtml = ([title, rows]) => `<h4>${title}</h4>` + (typeof rows === 'string'
  ? `<p>${rows}</p>`
  : `<dl>${rows.map(([k, v]) => `<dt>${keysHtml(k)}</dt><dd>${v}</dd>`).join('')}</dl>`);

const keysHtml = (k) => k.split(' / ').map((part) => part.split(' ').map((x) => `<kbd>${x}</kbd>`).join(' ')).join(' / ');

export function createMenu(actions) {
  const root = document.createElement('div');
  root.id = 'menu';
  root.innerHTML = `
    <div class="edge"><span></span><span></span><span></span></div>
    <nav class="panel">
      <div class="brand">VIDVINGE</div>
      <button data-a="pause">${svg('pause', true)}<span>Paus</span></button>
      <button data-a="map">${svg('map')}<span>Karta</span></button>
      <button data-a="home">${svg('home')}<span>Till hemmabasen</span></button>
      <button data-a="tours">${svg('medal')}<span>Flygningar</span></button>
      <button data-a="photo">${svg('camera')}<span>Fotoläge</span></button>
      <button data-a="settings">${svg('settings')}<span>Inställningar</span></button>
      <button data-a="controls">${svg('keys')}<span>Kontroller</span></button>
      <div class="spacer"></div>
      <button data-a="quit" class="quit">${svg('exit')}<span>Avsluta</span></button>
    </nav>
    <section class="controls">
      <h3>Kontroller</h3>
      ${CONTROLS.map(groupHtml).join('')}
    </section>`;
  document.body.appendChild(root);

  const pauseBtn = root.querySelector('[data-a="pause"]');
  root.querySelectorAll('button').forEach((b) => {
    // Knapparna får aldrig fokus: annars skulle mellanslag (broms) klicka på dem
    b.tabIndex = -1;
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => {
      const a = b.dataset.a;
      if (a === 'controls') { root.classList.toggle('show-controls'); return; }
      actions[a]?.();
      if (a !== 'pause') close();
    });
  });

  // Efter ett val fälls menyn in direkt och öppnas igen först när pekaren lämnat och kommit tillbaka
  function close() {
    root.classList.remove('show-controls', 'open');
    root.classList.add('closing');
  }
  // Fönstret når inte alltid ut till skärmkanten. Lämnar pekaren fönstret åt vänster
  // har den nått kanten, och då står menyn öppen tills pekaren är tillbaka i fönstret.
  const wentLeft = (e) => e.relatedTarget === null && e.clientX <= 1;
  root.addEventListener('mouseleave', (e) => {
    root.classList.remove('closing');
    if (!wentLeft(e)) root.classList.remove('show-controls');
  });
  document.documentElement.addEventListener('mouseleave', (e) => { if (wentLeft(e)) root.classList.add('open'); });
  addEventListener('mousemove', (e) => {
    if (!root.classList.contains('open')) return;
    root.classList.remove('open');
    if (!root.contains(e.target)) root.classList.remove('show-controls');
  });
  addEventListener('blur', () => root.classList.remove('open', 'show-controls'));

  return {
    setPaused(p) {
      pauseBtn.innerHTML = p ? `${svg('play', true)}<span>Fortsätt</span>` : `${svg('pause', true)}<span>Paus</span>`;
    },
  };
}
