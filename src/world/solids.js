// Kollisionslådor för byggnader, broar, kajer och fartyg.
// Varje låda: [x, z, halvbredd, halvdjup, vinkel, y0, y1] i världskoordinater.
const CELL = 48;

export class Solids {
  constructor() { this.sets = new Map(); }

  add(key, colliders, cx, cz, R) {
    const n = colliders.length / 7;
    const grid = new Map();
    for (let k = 0; k < n; k++) {
      const o = k * 7;
      const x = colliders[o], z = colliders[o + 1], hw = colliders[o + 2], hd = colliders[o + 3], a = colliders[o + 4];
      const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
      const ex = c * hw + s * hd, ez = s * hw + c * hd;
      for (let i = Math.floor((x - ex) / CELL); i <= Math.floor((x + ex) / CELL); i++) {
        for (let j = Math.floor((z - ez) / CELL); j <= Math.floor((z + ez) / CELL); j++) {
          const key2 = i * 100003 + j;
          let list = grid.get(key2);
          if (!list) grid.set(key2, (list = []));
          list.push(o);
        }
      }
    }
    this.sets.set(key, { data: colliders, grid, cx, cz, reach: R * 2.2 + 900 });
  }

  remove(key) { this.sets.delete(key); }

  *candidates(x, z) {
    const key = Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
    for (const set of this.sets.values()) {
      if (Math.abs(x - set.cx) > set.reach || Math.abs(z - set.cz) > set.reach) continue;
      const list = set.grid.get(key);
      if (!list) continue;
      for (const o of list) yield [set.data, o];
    }
  }

  static contains(d, o, x, z) {
    const dx = x - d[o], dz = z - d[o + 1], a = d[o + 4];
    const c = Math.cos(a), s = Math.sin(a);
    const u = dx * c + dz * s, v = -dx * s + dz * c;
    return Math.abs(u) <= d[o + 2] && Math.abs(v) <= d[o + 3];
  }

  // Högsta toppen av något fast föremål rakt under/över (x, z), eller -Infinity
  top(x, z, below = Infinity) {
    let best = -Infinity;
    for (const [d, o] of this.candidates(x, z)) {
      const y1 = d[o + 6];
      if (y1 > best && y1 <= below && Solids.contains(d, o, x, z)) best = y1;
    }
    return best;
  }

  // Är punkten inuti något föremål?
  inside(x, y, z) {
    for (const [d, o] of this.candidates(x, z)) {
      if (y > d[o + 5] && y < d[o + 6] - 0.05 && Solids.contains(d, o, x, z)) return true;
    }
    return false;
  }
}
