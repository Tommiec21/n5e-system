/**
 * POST1 (SMALL1, King 2026-12-28): a bonus added after a d20 roll (a forgotten modifier). Pure.
 * The Foundry side (workflow/post-bonus.mjs) posts a new roll message that replaces the original on its
 * action card, as a Will of Fire reroll does; the bonus is kept in the roll's breakdown.
 */
import { degreeOfSuccess } from "./degree.mjs";

/** A bonus the player may type: whole numbers and dice joined by + or - ("2", "-1", "1d4", "1d4 + 1"). "" when not valid. */
export function parseBonus(text) {
  const t = String(text ?? "").replace(/\s+/g, "").toLowerCase();
  if ( !t ) return "";
  if ( !/^[+-]?(\d+|\d*d\d+)([+-](\d+|\d*d\d+))*$/.test(t) ) return "";
  if ( /\d*d0|^[+-]?d|[+-]d/.test(t) && !/\d+d\d+/.test(t.replace(/^\+/, "")) ) return "";
  return t.replace(/^\+/, "");
}

/**
 * The new roll data after adding `value` (the bonus's rolled amount).
 * @param {object} data     the original message's flags.n5e.roll
 * @param {{value: number, label: string, formula: string}} bonus
 */
export function bonusAfterRoll(data, { value, label = "", formula = "" }) {
  const v = Number(value) || 0;
  const name = String(label).trim() || "Bonus";
  const total = (Number(data.total) || 0) + v;
  let degree = data.degree ?? null;
  if ( data.dc != null ) degree = degreeOfSuccess(total, Number(data.dc), { natural: data.natural, isSave: data.kind === "save", shift: data.degreeShift ?? 0 }).degree;
  const parts = [...(data.breakdown?.parts ?? []), { label: `${name} (added after the roll)`, value: v }];
  return {
    ...data, total, degree, bonus: (Number(data.bonus) || 0) + v,
    breakdown: { ...(data.breakdown ?? {}), parts },
    bonusAfter: [...(data.bonusAfter ?? []), { label: name, formula: String(formula || v), value: v }]
  };
}

/** The outcome line for the new total ("vs DC 15: Success"), or "". */
export function outcomeLine(data) {
  if ( data.dc == null || data.degree == null ) return "";
  const label = data.fourTier ? ["Critical Failure", "Failure", "Success", "Critical Success"][data.degree] : data.degree >= 2 ? "Success" : "Failure";
  return `vs DC ${data.dc}: ${label}`;
}
