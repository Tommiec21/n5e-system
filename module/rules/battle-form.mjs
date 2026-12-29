/**
 * FORM1 (PF2E2, King 2026-12-29): transformations (battle forms). Pure.
 *   {key: "battleForm", label: "Partial Expansion", ac: 18, size: "large", speed: {walk: 40, climb: 20},
 *    abilities: {str: 5}, priority?: 0}
 * While active, the form's numbers replace the creature's own (ability modifiers before skills, attacks and saves are
 * worked out; AC; each listed speed; size). Only one form applies: the highest priority, the latest on a tie. The
 * form's own attacks and look come from other elements on the same effect: grantItem (strike items, removed with
 * the form) and tokenImage (TOKEN1). When the form ends, everything is the creature's own again.
 */
const SIZES = ["tiny", "small", "medium", "large", "huge", "gargantuan"];
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];

/** The active form from the creature's sources, or null. */
export function battleFormOf(sources = []) {
  let best = null;
  for ( const s of sources ) for ( const e of (Array.isArray(s?.flags?.n5e?.rules) ? s.flags.n5e.rules : []) ) {
    if ( e?.key !== "battleForm" ) continue;
    const p = Number(e.priority) || 0;
    if ( best && best.priority > p ) continue;
    best = {
      label: e.label || s.name || "Battle form", priority: p,
      ac: Number.isFinite(Number(e.ac)) && e.ac !== "" && e.ac != null ? Number(e.ac) : null,
      size: SIZES.includes(e.size) ? e.size : null,
      speed: Object.fromEntries(Object.entries(e.speed ?? {}).filter(([, v]) => Number.isFinite(Number(v))).map(([k, v]) => [k, Number(v)])),
      abilities: Object.fromEntries(Object.entries(e.abilities ?? {}).filter(([k, v]) => ABILITIES.includes(k) && Number.isFinite(Number(v))).map(([k, v]) => [k, Number(v)]))
    };
  }
  return best;
}

/** AC replaced by the form (keeps the parts list honest). */
export function formAC(ac, form) {
  if ( form?.ac == null ) return ac;
  return { ...ac, value: form.ac, parts: [{ label: `${form.label} (battle form)`, value: form.ac }], form: true };
}
