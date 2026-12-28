/**
 * RULE2 adjustModifier (COMBO1b): an element that changes another source's modifier on matching rolls.
 *   {key: "adjustModifier", selector, source: "Bless", mode: add|upgrade|downgrade|override|suppress, value}
 * `source` matches a breakdown part's label (case-insensitive; "Weakened" also matches "Weakened 2").
 * add: + value · upgrade: at least value · downgrade: at most value · override: value · suppress: 0.
 * The part keeps its old value (`was`) so the breakdown shows it struck through. Pure.
 */
import { ruleSources, rollOptions, testPredicate, selectorNames } from "./elements.mjs";

const elementsOf = s => (Array.isArray(s.flags?.n5e?.rules) ? s.flags.n5e.rules : []).filter(e => e?.key === "adjustModifier");

/** The adjustModifier elements that apply to this roll: [{element, label}]. */
export function adjustmentsFor(actor, spec = {}, target = null) {
  const names = selectorNames(spec);
  const options = rollOptions(actor, spec, target);
  const out = [];
  for ( const source of ruleSources(actor) ) {
    if ( source.flags?.n5e?.ruleToggle?.enabled === false ) continue;
    for ( const e of elementsOf(source) ) {
      if ( e.on || (e.direction ?? "self") !== "self" ) continue;
      const selectors = [].concat(e.selector ?? []);
      if ( !selectors.some(s => names.includes(s)) ) continue;
      if ( !testPredicate(e.predicate, options) ) continue;
      out.push({ element: e, label: e.label || source.name });
    }
  }
  return out;
}

const matches = (label, source) => {
  const l = String(label ?? "").trim().toLowerCase();
  const s = String(source ?? "").trim().toLowerCase();
  return !!s && (l === s || l.startsWith(`${s} `) || l.startsWith(`${s} (`));
};

/** New value for one part under one adjustment. */
export function adjustValue(value, { mode, value: v }) {
  const n = Number(v) || 0;
  switch ( mode ) {
    case "add": return value + n;
    case "upgrade": return Math.max(value, n);
    case "downgrade": return Math.min(value, n);
    case "override": return n;
    case "suppress": return 0;
    default: return value;
  }
}

/**
 * Parts with the adjustments applied (new objects; the input is unchanged). Dice parts are suppressed or left alone.
 * @param {{label, value, dice?}[]} parts
 * @param {{element, label}[]} adjustments
 */
export function applyAdjustments(parts, adjustments = []) {
  if ( !adjustments.length ) return parts;
  return parts.map(p => {
    let value = p.value;
    const by = [];
    let suppressed = false;
    for ( const { element: e, label } of adjustments ) {
      if ( !matches(p.label, e.source) ) continue;
      if ( p.dice && e.mode !== "suppress" ) continue;
      if ( e.mode === "suppress" ) suppressed = true;
      value = adjustValue(value, e);
      by.push(label);
    }
    if ( !by.length ) return p;
    return { ...p, value, was: p.value, adjustedBy: by.join(", "), ...(suppressed && p.dice ? { dice: undefined, suppressed: true } : {}), ...(suppressed ? { suppressed: true } : {}) };
  });
}
