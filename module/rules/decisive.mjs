/**
 * ROLLINFO1 R2 (King 2026-12-28): decisive modifiers. A modifier is decisive when the roll without it would have a
 * different outcome: a hit would be a miss (or the reverse), a pass a fail, or, on a four-tier save, a different
 * degree. Natural 1s and crits on attacks don't depend on modifiers, so they never have a decisive one. Pure.
 */
import { degreeOfSuccess } from "./degree.mjs";

const signOf = dice => (String(dice ?? "").trim().startsWith("-") ? -1 : 1);

/**
 * Record what each dice modifier rolled: diceTotals are the extra dice terms' totals, in order, after the d20.
 * Only parts in use (not removed) with dice take a total, in the order they were added to the formula.
 * Returns new parts; on a count mismatch the parts come back unchanged.
 */
export function withRolledDice(parts = [], diceTotals = []) {
  const diced = parts.filter(p => p?.dice && !p.removed);
  if ( diced.length !== diceTotals.length ) return parts;
  let i = 0;
  return parts.map(p => (p?.dice && !p.removed ? { ...p, rolled: signOf(p.dice) * Number(diceTotals[i++]) } : p));
}

/** What each part in use added to the total: {label, value}. Dice parts need `rolled`; base values are skipped. */
export function contributions(parts = []) {
  return parts.filter(p => p && !p.removed && !p.base).map(p => ({ label: String(p.label ?? ""),
    value: p.dice ? (Number.isFinite(p.rolled) ? p.rolled : null) : Number(p.value) || 0 }))
    .filter(c => c.value);
}

/**
 * The outcome a total gives.
 * @param {"attack"|"check"|"save"} kind
 * @param {{dc: number, natural?: number, threshold?: number, fourTier?: boolean, shift?: number}} o
 */
export function outcomeOf(total, kind, { dc, natural, threshold = 20, fourTier = false, shift = 0 } = {}) {
  if ( kind === "attack" ) {
    if ( natural === 1 ) return "fumble";
    if ( natural >= threshold ) return "crit";
    return total >= dc ? "hit" : "miss";
  }
  const d = degreeOfSuccess(total, dc, { natural, isSave: kind === "save", shift }).degree;
  return fourTier ? `degree${d}` : d >= 2 ? "pass" : "fail";
}

/**
 * The labels of decisive modifiers.
 * @param {{total: number, parts: object[], kind: string, dc: number, natural?: number, threshold?: number,
 *   fourTier?: boolean, shift?: number, forced?: boolean}} roll   forced: an automatic success or failure
 * @returns {string[]}
 */
export function decisiveParts({ total, parts = [], kind, dc, natural, threshold, fourTier, shift, forced = false } = {}) {
  if ( forced || !Number.isFinite(Number(total)) || !Number.isFinite(Number(dc)) ) return [];
  const opts = { dc: Number(dc), natural, threshold, fourTier, shift };
  const now = outcomeOf(Number(total), kind, opts);
  if ( now === "crit" || now === "fumble" ) return [];
  return contributions(parts).filter(c => c.value != null && outcomeOf(Number(total) - c.value, kind, opts) !== now).map(c => c.label);
}

/** The card line: "Decided by Bless (+1d4), Flanking". */
export function decisiveText(labels = []) {
  return labels.length ? `Decided by ${labels.join(", ")}` : "";
}
