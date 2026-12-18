// Namn på platser. Orterna får namn ur sin stil och sitt frö,
// miljöerna har fasta poetiska namn. Allt är deterministiskt.
const PARTS = {
  nordic: [['Gran', 'Björk', 'Ek', 'Sjö', 'Mos', 'Ljung', 'Tall', 'Ren', 'Asp', 'Lom', 'Myr', 'Sälg'], ['vik', 'by', 'sta', 'ås', 'holm', 'torp', 'berga', 'näs', 'lunda', 'fors']],
  adobe: [['Röd', 'Sand', 'Sol', 'Glöd', 'Rost', 'Ockra', 'Torr', 'Brand', 'Salt', 'Lera'], ['klippan', 'dalen', 'staden', 'borg', 'heden', 'källan', 'porten', 'muren']],
  farm: [['Halm', 'Råg', 'Korn', 'Vind', 'Lärk', 'Hö', 'Ax', 'Linne', 'Vete', 'Ängs'], ['åker', 'gården', 'slätt', 'lund', 'vall', 'mark', 'tuna', 'löt']],
  alpine: [['Snö', 'Is', 'Fjäll', 'Sten', 'Moln', 'Kall', 'Örn', 'Bris', 'Ras', 'Kristall'], ['toppen', 'byn', 'säter', 'skaret', 'branten', 'kammen', 'passet', 'hyllan']],
};
const HARBOR = ['hamn', 'vik', 'sund', 'udde', 'strand'];
const KIND = { village: 'by', town: 'småstad', city: 'stad' };

export function townName(site) {
  let h = site.seed >>> 0;
  const r = () => { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return h / 4294967296; };
  const [pre, suf] = PARTS[site.style] || PARTS.nordic;
  const a = pre[Math.floor(r() * pre.length)];
  let b = site.coastal ? HARBOR[Math.floor(r() * HARBOR.length)] : suf[Math.floor(r() * suf.length)];
  // Undvik dubbla bokstäver i skarven (Sjöö...)
  if (a.slice(-1) === b[0]) b = b.slice(1);
  const name = a + b;
  let sub = KIND[site.kind];
  if (site.coastal) sub = site.kind === 'city' ? 'hamnstad' : 'hamn';
  else if (site.river) sub = `${KIND[site.kind]} vid floden`;
  return { name, sub };
}

export const BIOME_NAMES = {
  desert: { name: 'Röda ravinerna', sub: 'sandsten och torra floder' },
  dunes: { name: 'Det stora dynhavet', sub: 'sand så långt ögat når' },
  steppe: { name: 'Gyllene stäppen', sub: 'gräs och vind' },
  forest: { name: 'Granhavet', sub: 'skog och stilla sjöar' },
  mountain: { name: 'De vita bergen', sub: 'snö, sten och tunn luft' },
  ocean: { name: 'Ytterhavet', sub: 'salt och horisont' },
};
