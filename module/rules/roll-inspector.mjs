/**
 * ROLLINFO1 R1 (King 2026-12-28): the roll inspector's content, pure. One section per chat message:
 *   d20 rolls: the dice (kept and dropped), natural result, crit range, every modifier with its status, the total,
 *              then the DC or each target's AC (what the viewer may see) with the margin, four-tier thresholds and
 *              decisive modifiers, then anything that came after (bonus after the roll, Will of Fire);
 *   damage:    each part's formula, dice and type, crit, then what applying did to each creature, step by step.
 */
import { degreeOfSuccess } from "./degree.mjs";
import { decisiveParts } from "./decisive.mjs";

const list = v => (Array.isArray(v) ? v : []);
const signed = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
const MODE_LABELS = { normal: "Normal", advantage: "Advantage (higher d20)", disadvantage: "Disadvantage (lower d20)" };
const DEGREE_LABELS = ["Critical Failure", "Failure", "Success", "Critical Success"];
const ATTACK_LABELS = { hit: "Hit", miss: "Miss", crit: "Critical hit", fumble: "Natural 1: miss" };

/** One modifier row. edits: may this viewer see unticked and added modifiers? */
export function modifierRow(p, { edits = true } = {}) {
  if ( !edits && (p.removed || p.added) ) return null;
  const value = p.dice ? `${p.dice}${Number.isFinite(p.rolled) ? ` (rolled ${p.rolled})` : ""}` : p.base ? String(p.value) : signed(Number(p.value) || 0);
  const status = p.removed ? "Unticked in the roll dialog" : p.added ? "Added by the roller" : p.was !== undefined
    ? `Changed from ${p.base ? p.was : signed(Number(p.was) || 0)}${p.adjustedBy ? ` by ${p.adjustedBy}` : ""}` : "";
  return { label: String(p.label ?? ""), value, status, removed: !!p.removed };
}

/**
 * @param {object} roll        flags.n5e.roll
 * @param {object} [o]
 * @param {{value: number, kept: boolean}[]} [o.faces]  the d20 results
 * @param {{breakdown?: boolean, edits?: boolean, dc?: boolean, ac?: boolean, decisive?: boolean}} [o.view]
 * @param {{label: string, total: number}[]} [o.after]
 */
export function inspectD20(roll = {}, { faces = [], view = {}, after = [] } = {}) {
  const { breakdown = true, edits = true, dc: seeDC = true, ac: seeAC = true, decisive = true } = view;
  const threshold = Number(roll.threshold) || 20;
  const total = Number(roll.total);
  const parts = list(roll.breakdown?.parts);
  const against = [];
  if ( roll.kind === "attack" ) {
    if ( seeAC ) for ( const t of list(roll.targets) ) {
      const ac = Number(t.ac);
      if ( !Number.isFinite(ac) ) continue;
      const result = roll.natural === 1 ? "fumble" : roll.natural >= threshold ? "crit" : total >= ac ? "hit" : "miss";
      against.push({ label: `${t.name ?? "Target"}: AC ${ac}`, margin: signed(total - ac), outcome: ATTACK_LABELS[result], tiers: [],
        decisive: decisive && breakdown ? decisiveParts({ total, parts, kind: "attack", dc: ac, natural: roll.natural, threshold }) : [] });
    }
  } else if ( roll.dc != null && seeDC ) {
    const dc = Number(roll.dc);
    const d = roll.degree ?? degreeOfSuccess(total, dc, { natural: roll.natural, isSave: roll.kind === "save", shift: roll.degreeShift ?? 0 }).degree;
    against.push({ label: `DC ${dc}`, margin: signed(total - dc), outcome: roll.fourTier ? DEGREE_LABELS[d] : d >= 2 ? "Success" : "Failure",
      tiers: roll.fourTier ? [`Critical Failure: ${dc - 5} or less`, `Failure: ${dc - 4} to ${dc - 1}`, `Success: ${dc} to ${dc + 4}`, `Critical Success: ${dc + 5} or more`] : [],
      forced: !!roll.forced,
      decisive: decisive && breakdown ? decisiveParts({ total, parts, kind: roll.kind === "save" ? "save" : "check", dc, natural: roll.natural,
        fourTier: roll.fourTier, shift: roll.degreeShift ?? 0, forced: roll.forced }) : [] });
  }
  return {
    kind: "d20", title: String(roll.label ?? "Roll"), name: roll.name ?? "",
    dice: { mode: MODE_LABELS[roll.mode] ?? "Normal", faces: list(faces).map(f => ({ value: f.value, kept: f.kept !== false })),
      natural: roll.natural ?? null, critRange: threshold < 20 ? `${threshold}–20` : "20",
      extra: roll.extra ? String(roll.extra) : "",
      // ROLL2: a substituted d20.
      substitute: roll.substitute ? `${roll.substitute.value} (${roll.substitute.label})` : "" },
    modifiers: breakdown ? parts.map(p => modifierRow(p, { edits })).filter(Boolean) : null,
    bonus: breakdown ? signed(Number(roll.bonus) || 0) : null,
    total, against,
    after: list(after).map(a => ({ label: a.label, total: a.total }))
  };
}

/**
 * @param {object} damage            flags.n5e.damage
 * @param {object[]} [applications]  flags.n5e.damageApplication.recipients of the messages that applied it
 */
export function inspectDamage(damage = {}, applications = []) {
  const parts = list(damage.rollTrace?.parts).length ? list(damage.rollTrace.parts)
    : list(damage.instances).map(i => ({ type: i.type, amount: i.amount, formula: "", dice: [] }));
  return {
    kind: "damage", title: damage.crit ? "Critical damage" : "Damage", crit: !!damage.crit,
    parts: parts.map(p => ({ type: p.type || "untyped", amount: p.amount, formula: p.formula ?? "",
      normalFormula: p.normalFormula && p.normalFormula !== p.formula ? p.normalFormula : "",
      dice: list(p.dice).map(d => ({ formula: d.formula, results: list(d.results).map(r => ({ value: r.value, kept: r.kept !== false })) })) })),
    total: Number(damage.total) || parts.reduce((t, p) => t + (Number(p.amount) || 0), 0),
    penalty: damage.dealtPenalty ? String(damage.dealtPenalty.label ?? damage.dealtPenalty.amount ?? "") : "",
    applied: list(applications).map(a => ({ name: a.actorName ?? "", mode: a.mode ?? "full", rolled: a.rolled, input: a.damageInput,
      steps: list(a.steps).map(String), final: a.finalDamage, hp: a.hpDamage ?? 0, cp: a.cpDamage ?? 0,
      reaction: a.reaction ? `${a.reaction}${a.rolledReduction ? ` (−${a.rolledReduction})` : ""}${a.reactionMultiplier && a.reactionMultiplier !== 1 ? ` (×${a.reactionMultiplier})` : ""}` : "" }))
  };
}
