// Poäng för konster, ringar, valv och landningsplatser: summan för flygturen
// syns en stund uppe till höger, konstens namn tonas fram nere i bilden.
const $ = (id) => document.getElementById(id);

export function createScore(discovery) {
  let flightScore = 0;
  let hideT = 0;
  discovery.save.score ||= 0;
  return function award(points, label) {
    if (award.off) return; // Flyg fritt
    flightScore += points;
    discovery.save.score += points;
    discovery.persist();
    $('score-num').textContent = flightScore.toLocaleString('sv-SE');
    const el = $('score');
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump', 'show');
    clearTimeout(hideT); hideT = setTimeout(() => el.classList.remove('show'), 4500);
    const pop = document.createElement('div');
    pop.className = 'trick';
    pop.innerHTML = `<b>${label}</b><span>+${points}</span>`;
    $('tricks').appendChild(pop);
    setTimeout(() => pop.remove(), 2600);
  };
}
