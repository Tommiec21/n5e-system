/** Adversary AI: snapshot + profile -> goal and ranked suggestions (pure, deterministic). */
import { runTree } from "./tree.mjs";
import { DEFAULT_TREE, GOALS } from "./trees.mjs";
import { scoreOption } from "./score.mjs";
import { normalizeProfile } from "./profile.mjs";

const BONUS = new Set(["bonus", "bonusAction"]);

/**
 * Everything the GM may pick instead of the suggestion: each usable option and who it can be aimed at.
 * @returns {{id, name, bonus: boolean, range: number, targets: string[]}[]}
 */
export function choicesFor(snapshot, rawProfile) {
  const profile = normalizeProfile(rawProfile);
  const { self } = snapshot;
  const others = snapshot.units.filter(u => u.id !== self.id);
  const foes = others.filter(u => u.side !== self.side && (u.hp.value > 0 || profile.downed === "attack"));
  const friends = [self, ...others.filter(u => u.side === self.side && u.hp.value > 0)];
  return snapshot.options.filter(o => o.usable && o.activation !== "reaction").map(o => {
    const friendly = o.kind === "heal" || o.kind === "buff";
    const pool = friendly ? (o.selfOnly ? [self] : friends) : foes;
    return { id: o.id, name: o.name, bonus: BONUS.has(o.activation), range: o.area?.self ? o.area.size : o.range, targets: pool.map(u => u.id) };
  });
}

/**
 * @param {{self: object, units: object[], options: object[], manual?: string[]}} snapshot
 * @param {object} rawProfile
 */
export function decide(snapshot, rawProfile, { tree = DEFAULT_TREE, limit = 3, rng = Math.random } = {}) {
  const profile = normalizeProfile(rawProfile);
  const { self, options } = snapshot;
  const others = snapshot.units.filter(u => u.id !== self.id);
  const allies = others.filter(u => u.side === self.side && u.hp.value > 0);
  const enemies = others.filter(u => u.side !== self.side && (u.hp.value > 0 || profile.downed === "attack"));
  const { result, trace } = runTree(tree, { self, allies, enemies, options, profile });
  const key = result?.goal ?? "attack";
  const goal = GOALS[key];
  const out = { goal: key, label: goal.label, trace, actions: [], bonus: [], manual: snapshot.manual ?? [] };
  if ( key === "skip" ) return out;

  const ranked = [];
  for ( const option of options.filter(o => o.usable) ) {
    const pool = option.kind === "heal" || option.kind === "buff" ? (option.selfOnly ? [self] : [self, ...allies]) : enemies;
    const best = pool.map(target => scoreOption(option, target, { self, allies, enemies, profile, goal }))
      .filter(Boolean).sort((a, b) => b.score - a.score)[0];
    if ( best && best.score > 0 ) ranked.push({ id: option.id, name: option.name, activation: option.activation,
      score: best.score, range: best.range, targetId: best.target.id, targetName: best.target.name, move: Math.round(best.move), dash: best.dash, reasons: best.reasons });
  }
  ranked.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  out.actions = ranked.filter(r => !BONUS.has(r.activation) && r.activation !== "reaction").slice(0, limit);
  // Low difficulty: any of its best three can come first.
  if ( profile.difficulty === "low" && out.actions.length > 1 ) {
    const [pick] = out.actions.splice(Math.floor(rng() * out.actions.length), 1);
    out.actions.unshift(pick);
  }
  out.bonus = ranked.filter(r => BONUS.has(r.activation)).slice(0, 1);
  return out;
}
