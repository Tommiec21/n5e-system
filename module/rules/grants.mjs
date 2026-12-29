/**
 * EFF2 (PF2E2, King 2026-12-29): tracked item grants, choice prompts and hidden effects. Pure.
 *
 *   grantItem: {key: "grantItem", uuid: "Compendium.n5e.…", choices?: {flag: value}}. While its source (an item or
 *     effect on the actor) is there, the granted item is too: added once, linked by flags.n5e.grantedBy
 *     {sourceUuid, index}, removed with its source. Preset choices go onto the granted item.
 *   choiceSet: {key: "choiceSet", flag: "element", prompt: "Choose an element", choices: [{value, label}] or
 *     from: "damageTypes" | "conditions" | "skills"}. Asked when the source is added; the answer is stored at
 *     flags.n5e.choices.<flag>, and "{choice:element}" in the source's other elements reads it.
 *   hidden effects: flags.n5e.hidden on an effect: players see "Unknown effect"; its changes still apply.
 */
const list = v => (Array.isArray(v) ? v : []);

/** The grants a source asks for: [{uuid, index, choices}]. */
export function grantsOf(source) {
  return list(source?.flags?.n5e?.rules).map((e, index) => ({ e, index })).filter(({ e }) => e?.key === "grantItem" && e.uuid)
    .map(({ e, index }) => ({ uuid: String(e.uuid), index, choices: e.choices && typeof e.choices === "object" ? e.choices : null }));
}

/** Grants not yet on the actor (items carrying flags.n5e.grantedBy). */
export function missingGrants(source, items = []) {
  const have = new Set(list(items).map(i => i.flags?.n5e?.grantedBy).filter(g => g?.sourceUuid === source?.uuid).map(g => g.index));
  return grantsOf(source).filter(g => !have.has(g.index));
}

/** Items granted by a source (to remove with it). */
export const grantedBy = (sourceUuid, items = []) => list(items).filter(i => i.flags?.n5e?.grantedBy?.sourceUuid === sourceUuid);

/** The choice prompts on a source not yet answered: [{flag, prompt, choices: [{value, label}]}]. */
export function pendingChoices(source, registries = {}) {
  const answered = source?.flags?.n5e?.choices ?? {};
  return list(source?.flags?.n5e?.rules).filter(e => e?.key === "choiceSet" && e.flag && answered[e.flag] === undefined).map(e => ({
    flag: String(e.flag), prompt: e.prompt || "Choose one",
    choices: list(e.choices).length ? list(e.choices).map(c => (typeof c === "object" ? { value: String(c.value), label: c.label ?? String(c.value) } : { value: String(c), label: String(c) }))
      : Object.entries(registries[e.from] ?? {}).map(([value, d]) => ({ value, label: d?.label ?? value }))
  })).filter(p => p.choices.length);
}

/** "{choice:flag}" in an element's string values, filled from its source's answers. */
export function withChoices(element, source) {
  const answers = source?.flags?.n5e?.choices;
  if ( !answers || !element ) return element;
  const fill = v => (typeof v === "string" ? v.replace(/\{choice:(\w+)\}/g, (all, f) => (answers[f] !== undefined ? String(answers[f]) : all))
    : Array.isArray(v) ? v.map(fill) : v);
  return Object.fromEntries(Object.entries(element).map(([k, v]) => [k, fill(v)]));
}

/** What a viewer sees of an effect: hidden ones are "Unknown effect" to players. */
export function shownEffect(effect, isGM = false) {
  if ( isGM || !effect?.flags?.n5e?.hidden ) return { name: effect?.name ?? "", img: effect?.img ?? "", description: effect?.description ?? "", hidden: !!effect?.flags?.n5e?.hidden };
  return { name: "Unknown effect", img: "icons/svg/mystery-man.svg", description: "", hidden: true };
}
