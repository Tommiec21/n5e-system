import { pointInTemplate, templateFields } from "../area.mjs";

/**
 * Adversary AI: scores one option against one target (pure).
 * Scaffolding limits: straight-line distance (walls only stop movement) and no difficult terrain or elevation.
 *
 * Unit: {id, name, side, x, y (feet), size (squares), hp: {value, max}, ac, saves, role, caster, threat,
 *        bloodied, downed}. Option: {id, name, kind, range, area, cost, attack, save, dc, average, conditions}.
 */
const SPEND = { conserve: 0.6, balanced: 0.25, spend: 0.05 };

/** Feet between two units' nearest squares (adjacent = 5). */
export function gap(a, b) {
  const centres = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  return Math.max(0, centres - ((a.size ?? 1) + (b.size ?? 1)) * 2.5 + 5);
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Chance the option lands: attack against AC, or the target failing the save. */
export function landChance(option, target, knowledge) {
  const full = knowledge === "full";
  if ( option.attack != null ) return clamp((21 + option.attack - (full ? target.ac : 15)) / 20, 0.05, 0.95);
  if ( option.save ) return clamp((option.dc - 1 - (full ? target.saves?.[option.save] ?? 0 : 2)) / 20, 0.05, 0.95);
  return 1;
}

function targetWeight(target, distance, targeting) {
  switch ( targeting ) {
    case "weakest": return target.bloodied ? 1.5 : 1;
    case "dangerous": return 1 + (target.threat ?? 0);
    case "casters": return target.caster ? 1.5 : 1;
    default: return 1 + Math.max(0, 60 - distance) / 120;
  }
}

/** Units an area would catch: cones and lines are aimed from the caster at the target. */
export function caughtBy(option, self, target, units) {
  const { area } = option;
  const direction = Math.atan2(target.y - self.y, target.x - self.x) * 180 / Math.PI;
  const aimed = area.shape === "cone" || area.shape === "line";
  const origin = aimed || area.self ? self : target;
  const template = area.shape === "cube" ? { t: "circle", distance: area.size / 2 } : templateFields(area, direction);
  return units.filter(u => pointInTemplate(template, origin, u));
}

const adjacent = (a, b) => gap(a, b) <= 5;

/** How the temperament and difficulty weigh this target. */
function temperWeight(option, target, { self, allies, profile }, friendly) {
  let w = 1;
  switch ( profile.temperament ) {
    case "aggressive": if ( option.kind === "damage" ) w *= 1.2; break;
    case "cautious": if ( friendly ? target === self && self.bloodied : option.range > 5 ) w *= 1.3; break;
    case "defensive": if ( friendly || allies.some(a => adjacent(a, target)) ) w *= 1.3; break;
    case "opportunist": if ( !friendly && (target.bloodied || target.hampered) ) w *= 1.3; break;
  }
  if ( !friendly && profile.difficulty === "high" ) {
    if ( target.bloodied ) w *= 1.3;
    if ( allies.some(a => adjacent(a, target)) ) w *= 1.2;
  }
  return w;
}

/**
 * @returns {{score, target, move, dash, reasons: string[]}|null}  null when it cannot be used on this target
 */
export function scoreOption(option, target, { self, allies, enemies, profile, goal }) {
  const friendly = option.kind === "heal" || option.kind === "buff";
  const distance = target === self ? 0 : gap(self, target);
  const range = option.area?.self ? option.area.size : option.range;
  const move = Math.max(0, distance - range);
  if ( move > self.speed * 2 ) return null;
  const dash = move > self.speed;
  const reasons = [];
  const weights = goal.weights ?? {};
  let value;
  if ( friendly ) {
    const missing = target.hp.max ? 1 - target.hp.value / target.hp.max : 0;
    value = option.kind === "heal" ? Math.min(option.average || 5, target.hp.max - target.hp.value) : 5 + 5 * missing;
    if ( value <= 0 ) return null;
    reasons.push(option.kind === "heal" ? `${target.name} is hurt` : `strengthens ${target.name}`);
  } else {
    const chance = landChance(option, target, profile.knowledge);
    value = (option.average ?? 0) * chance + (option.conditions?.length ? 8 * chance : 0);
    reasons.push(`${Math.round(chance * 100)}% to land`);
    if ( option.area ) {
      const foes = caughtBy(option, self, target, enemies).length;
      const friends = caughtBy(option, self, target, allies).length;
      value *= Math.max(1, foes);
      value -= friends * (option.average ?? 5);
      reasons.push(`catches ${foes} foe(s), ${friends} ally(ies)`);
    }
    if ( option.average && profile.knowledge === "full" && option.average * chance >= target.hp.value ) { value *= 1.5; reasons.push("may drop the target"); }
  }
  let score = value * (weights[option.kind] ?? 1) * (friendly ? 1 : targetWeight(target, distance, goal.targeting ?? profile.targeting));
  score *= temperWeight(option, target, { self, allies, profile }, friendly);
  score -= (option.cost ?? 0) * SPEND[profile.chakra];
  if ( move > 0 ) {
    score *= dash ? 0.25 : profile.temperament === "defensive" ? 0.7 : 0.9;
    reasons.push(dash ? `needs a Dash (${Math.round(move)} ft)` : `move ${Math.round(move)} ft first`);
  }
  return { score: Math.round(score * 10) / 10, target, move, dash, range, reasons };
}
