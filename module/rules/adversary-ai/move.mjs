/**
 * Adversary AI movement (pure). Works in grid squares: a footprint's top-left square. Each step, diagonals
 * included, costs one square's distance. It may pass through allies but not foes, and never ends on anyone.
 */
import { gap } from "./score.mjs";

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const key = c => `${c.x},${c.y}`;

const overlap = (a, sa, b, sb) => a.x < b.x + sb && b.x < a.x + sa && a.y < b.y + sb && b.y < a.y + sa;

/** Compares two score lists; lower wins. */
function compare(a, b) {
  for ( let i = 0; i < a.length; i++ ) if ( a[i] !== b[i] ) return a[i] - b[i];
  return 0;
}

/**
 * @param {object} o
 * @param {object} o.self, o.target  units {x, y (centre, feet), size, speed, side}
 * @param {number} o.range           feet it needs to be within of the target
 * @param {object[]} o.units         everyone on the map, self included
 * @param {object} o.profile
 * @param {boolean} [o.retreat]
 * @param {number} [o.step]          feet per square
 * @param {(a, b) => boolean} [o.passable]  false when a wall is in the way
 * @returns {{from, path: {x, y}[], cost: number, dash: boolean, inRange: boolean, provokes: string[]}}
 */
export function planMove({ self, target, range, units, profile, retreat = false, step = 5, passable = () => true }) {
  const size = self.size ?? 1;
  const cellOf = u => ({ x: Math.round(u.x / step - (u.size ?? 1) / 2), y: Math.round(u.y / step - (u.size ?? 1) / 2) });
  const at = c => ({ ...self, x: (c.x + size / 2) * step, y: (c.y + size / 2) * step });
  const others = units.filter(u => u.id !== self.id);
  const foes = others.filter(u => u.side !== self.side && u.hp.value > 0);
  const allies = others.filter(u => u.side === self.side && u.hp.value > 0);
  const blocks = (cell, list) => list.some(u => overlap(cell, size, cellOf(u), u.size ?? 1));

  const start = cellOf(self);
  const speed = Math.floor((self.speed ?? 30) / step);
  const seen = new Map([[key(start), { cell: start, steps: 0, prev: null }]]);
  const queue = [seen.get(key(start))];
  for ( let i = 0; i < queue.length; i++ ) {
    const node = queue[i];
    if ( node.steps >= speed * 2 ) continue;
    for ( const [dx, dy] of NEIGHBOURS ) {
      const cell = { x: node.cell.x + dx, y: node.cell.y + dy };
      if ( seen.has(key(cell)) || blocks(cell, foes) || !passable(node.cell, cell) ) continue;
      const next = { cell, steps: node.steps + 1, prev: node };
      seen.set(key(cell), next);
      queue.push(next);
    }
  }
  const ends = queue.filter(n => n.steps === 0 || !blocks(n.cell, others));
  const nearestFoe = p => foes.length ? Math.min(...foes.map(f => gap(p, f))) : 0;
  const threats = p => foes.filter(f => gap(p, f) <= 5).length;
  const nearestAlly = p => allies.length ? Math.min(...allies.map(a => gap(p, a))) : 0;

  const best = (list, score) => list.map(n => ({ n, s: [...score(at(n.cell), n), n.cell.y, n.cell.x] }))
    .sort((a, b) => compare(a.s, b.s))[0]?.n;
  const normal = ends.filter(n => n.steps <= speed);
  let chosen;
  if ( retreat ) chosen = best(normal, (p, n) => [-nearestFoe(p), n.steps]);
  else {
    const inRange = normal.filter(n => gap(at(n.cell), target) <= range);
    const prefer = {
      aggressive: (p, n) => [range > 5 ? threats(p) : 0, n.steps],
      cautious: (p, n) => [-nearestFoe(p), n.steps],
      defensive: (p, n) => [nearestAlly(p), n.steps],
      opportunist: (p, n) => [threats(p), n.steps]
    }[profile.temperament];
    chosen = inRange.length ? best(inRange, prefer) : best(ends, (p, n) => [gap(p, target), n.steps]);
  }
  chosen ??= seen.get(key(start));

  const path = [];
  for ( let n = chosen; n?.prev; n = n.prev ) path.unshift(n.cell);
  const provokes = new Set();
  let from = start;
  for ( const cell of path ) {
    for ( const f of foes ) if ( gap(at(from), f) <= 5 && gap(at(cell), f) > 5 ) provokes.add(f.name);
    from = cell;
  }
  return { from: start, path, cost: chosen.steps * step, dash: chosen.steps > speed,
    inRange: gap(at(chosen.cell), target) <= range, provokes: [...provokes] };
}
