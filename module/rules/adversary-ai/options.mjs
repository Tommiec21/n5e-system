/** Adversary AI: turns an item's activities into one option, or null when it has nothing the AI can use (pure). */
import { averageFormula } from "./dice.mjs";

const damageOf = (activity, resolve) => (activity?.damage?.parts ?? []).reduce((sum, p) => sum + averageFormula(resolve(p.formula)), 0);

/**
 * @param {object} o
 * @param {object[]} o.activities   effective activities
 * @param {object} o.range          {type: "self"|"touch"|"feet"|"special"..., value}
 * @param {object|null} o.area      from rules/area.mjs areaOf
 * @param {object} o.numbers        {attack, dc} for the item's discipline
 * @param {(f: string) => string} [o.resolve]  fills @ terms in a formula
 * @returns {object|null}
 */
export function optionFrom({ activities = [], range = {}, area = null, numbers = {}, resolve = f => f }) {
  const attack = activities.find(a => a.type === "attack");
  const save = activities.find(a => a.type === "save");
  const damage = activities.find(a => a.type === "damage");
  const heal = activities.find(a => a.type === "heal");
  const effect = activities.find(a => a.type === "effect");
  const hit = attack ?? save ?? damage;
  const average = Math.max(damageOf(attack, resolve), damageOf(save, resolve), damageOf(damage, resolve)) * (attack?.attack?.count ?? 1);
  const conditions = (save?.inflicts ?? attack?.inflicts ?? []).map(c => c.label ?? c.key);

  let feet = null;
  if ( range.type === "feet" ) feet = Number(range.value) || null;
  else if ( range.type === "touch" || attack?.attack?.range === "melee" ) feet = 5;
  if ( area?.self ) feet = 0;

  if ( hit && (average > 0 || conditions.length) ) {
    if ( feet == null ) return null;
    return { kind: average > 0 ? "damage" : "control", range: feet, area, average, conditions,
      attack: attack ? numbers.attack : null, save: attack ? null : save?.save?.abilities?.[0] ?? null,
      dc: attack ? null : numbers.dc ?? null };
  }
  const selfOnly = range.type === "self" || effect?.effect?.target === "self";
  if ( heal ) return { kind: "heal", range: feet ?? 5, area: null, average: averageFormula(resolve(heal.heal?.formula)), selfOnly };
  if ( effect ) return { kind: "buff", range: feet ?? 5, area: null, average: 0, selfOnly };
  return null;
}
