/**
 * Contextual rule elements. Authored JSON lives on items/effects at flags.n5e.rules.
 * No evaluated code or arbitrary property paths: predicates test explicit roll options only.
 * Bonuses stack additively, matching N5e; sources remain separate for the chat breakdown.
 *
 * Rule elements v2 (STD1; docs/STD_SPEC.md):
 *   key        modifier, degreeShift, advantage, disadvantage, autoFail, autoSucceed, reroll,
 *              maximizeDice, minimumDie, critRange, damage, damageHandling, addRanks, inflict,
 *              effect, resource, note
 *   direction  self (my rolls; default), imposed (rolls others make against my action: read from the
 *              action card), against (rolls others make that target me)
 *   scope      always (default), action (only on the action it was chosen for: an action effect's
 *              element never acts from the actor; it is copied onto the card), turn, round
 *   uses       how many matching rolls it applies to (counted on the action card)
 *   targets    all (default), one (the first target that rolls uses it up), chosen
 *   on         a trigger event (STD4; criticalHit from STD6b)
 *   rerollBelow (STD6b) damage dice showing the value or less are rerolled once, keeping the new result
 *   critAbilityMod (STD6b fix) a critical hit adds the ability modifier this many more times
 *   maximizeAfter (STD6d) after the damage roll, this many of its dice (the lowest) count as their maximum
 *   areaSize / ignoreComponent (ENG1b, action effects) the cast's area grows by value (or by shape:
 *              shapes {sphere, cube, cone, line, cylinder}); a component (hs, cm, cs, m) isn't needed
 *   heal / resave (ENG1a, triggers only) heal {formula, pool, who}; resave {ability, dc}: roll the save,
 *              and on a success the effect carrying it ends. damage with `on` posts a damage card
 *              {formula, damageType, who, unreducible}.
 *   adjustModifier (RULE2) {selector, source, mode: add|upgrade|downgrade|override|suppress, value}: changes
 *              another source's modifier on matching rolls (rules/adjust-modifier.mjs)
 *   itemAlteration (RULE2) {itemType?, keyword?, itemName?, property: cost|range|areaSize|damageDice|uses|activation,
 *              mode: add|override, value}: changes matching items' prepared data (rules/item-alteration.mjs)
 *   onCondition (TRIG2) with on: conditionApplied / conditionEnded, only that condition or state key
 * No engine line names content: every source is read from data.
 */
import { withChoices } from "./grants.mjs";
const list = value => value ? Array.from(value) : [];

export const ELEMENT_KEYS = ["modifier", "degreeShift", "advantage", "disadvantage", "autoFail", "autoSucceed", "reroll",
  "maximizeDice", "minimumDie", "critRange", "damage", "damageHandling", "addRanks", "inflict", "effect", "resource", "note",
  // STD3: "can't gain advantage" (removes advantage sources) and a cost-reduction cap on casting.
  "noAdvantage", "costReduction",
  // STD4: attacks per Attack action, and skills that may stand in for Initiative.
  "attacks", "initiativeOptions",
  // STD6b: reroll low damage dice once.
  "rerollBelow", "critAbilityMod", "maximizeAfter",
  // ENG1a: trigger outcomes that heal, or end the effect on a successful save.
  "heal", "resave",
  // ENG1b: action effects that change the jutsu as cast (area size, components).
  "areaSize", "ignoreComponent",
  // RULE2 (COMBO1b): change another source's modifier; change another item's data.
  "adjustModifier", "itemAlteration",
  // ROLL2: treat the d20 as a set value.
  "substituteRoll",
  // DMG2: change damage as it's dealt; exceptions on resistance, immunity and vulnerability.
  "damageAlteration", "iwrException",
  // EFF2: tracked item grants and choice prompts (handled when the source is added; see rules/grants.mjs).
  "grantItem", "choiceSet",
  // TOKEN1: the token's light, image and name while active (rules/token-effects.mjs).
  "tokenLight", "tokenImage", "tokenName",
  // FORM1: a battle form's numbers replace the creature's own (rules/battle-form.mjs).
  "battleForm"];
export const ELEMENT_DIRECTIONS = ["self", "imposed", "against"];
export const ELEMENT_SCOPES = ["always", "action", "turn", "round"];
export const ELEMENT_TARGETS = ["all", "one", "chosen"];
export const ELEMENT_EVENTS = ["initiative", "turnStart", "turnEnd", "hit", "miss", "failedSave", "succeededSave", "damageDealt", "damageTaken", "zeroHP", "criticalHit",
  // TRIG2 (COMBO1b): before a roll or damage, conditions and effects coming and going, end of round and of combat.
  "beforeRoll", "beforeDamageTaken", "conditionApplied", "conditionEnded", "effectCreated", "effectEnded", "roundEnd", "combatEnd"];

/** Does this element act from its owner's own sheet? (Not one bound to an action, not a trigger.) */
export const actsFromActor = e => (e.direction ?? "self") === "self" && (e.scope ?? "always") !== "action" && !e.on;

/** "lvl(level:value,...)": the value for this level (0 below the first entry). */
export function levelValue(table, level) {
  let out = 0;
  for ( const [, l, v] of String(table).matchAll(/(\d+)\s*:\s*(-?\d+)/g) ) if ( level >= Number(l) ) out = Number(v);
  return out;
}

/**
 * ENG1b: what the cast's action effects change about the jutsu itself: {grow: {all, shapes}, ignore: [components]}.
 * Level-scaled values read the caster's level.
 */
export function castShaping(actionEffects = [], level = 0) {
  const out = { grow: { all: 0, shapes: {} }, ignore: [] };
  const val = v => (typeof v === "string" && v.startsWith("lvl(") ? levelValue(v, level) : Number(v) || 0);
  for ( const fx of actionEffects ) {
    for ( const e of fx.rules ?? [] ) {
      if ( e.key === "areaSize" ) {
        out.grow.all += val(e.value ?? 0);
        for ( const [shape, v] of Object.entries(e.shapes ?? {}) ) out.grow.shapes[shape] = (out.grow.shapes[shape] ?? 0) + val(v);
      } else if ( e.key === "ignoreComponent" && e.component && !out.ignore.includes(e.component) ) out.ignore.push(e.component);
    }
  }
  return out;
}

/**
 * An element's value read for its owner (STD6d): "lvl(6:2,10:4)" by level; "mod(int,wis,cha)" is the
 * highest of those ability modifiers (Agile's initiative bonus); "ranks(-2)" is that many per rank of
 * the condition carrying it (CCOND1: Network Distortion's −2 Chakra Control per rank). Anything else
 * is returned as is.
 */
export function elementValue(value, owner, source = null) {
  const s = String(value);
  if ( s.startsWith("lvl(") ) return levelValue(s, owner?.system?.level ?? 0);
  const r = s.match(/^ranks\((-?\d+)\)$/);
  if ( r ) return Number(r[1]) * Math.max(1, Number(source?.system?.effectiveRanks ?? source?.system?.ranks ?? 1) || 1);
  const m = s.match(/^mod\(([^)]*)\)$/);
  if ( !m ) return value;
  const abilities = owner?.system?.abilities ?? {};
  const mods = m[1].split(",").map(k => Number(abilities[k.trim()]?.mod ?? 0));
  return mods.length ? Math.max(...mods) : 0;
}

/** The selector names a roll answers to. */
export function selectorNames(spec = {}) {
  return ["all", spec.kind, spec.type, spec.type && spec.key && `${spec.type}:${spec.key}`, spec.scope && `${spec.kind}:${spec.scope}`,
    spec.damageType && `${spec.kind}:${spec.damageType}`].filter(Boolean);
}

const selects = (element, names) => {
  const selectors = Array.isArray(element.selector) ? element.selector : [element.selector];
  return selectors.some(s => typeof s === "string" && s.length && names.includes(s));
};

const elementsOf = source => (Array.isArray(source.flags?.n5e?.rules) ? source.flags.n5e.rules : []).filter(e => e && typeof e === "object");

/**
 * ROLL2 (King 2026-12-28): limited uses on an effect's or item's own elements. `uses: N` lets the element apply to
 * N rolls; after that only that element is off (the rest of its effect stays). Spent counts live on the source:
 * flags.n5e.spent[<index in flags.n5e.rules>].
 */
export const spentCount = (source, index) => Number(source?.flags?.n5e?.spent?.[index]) || 0;
export const usesLeft = (element, source, index) => (Number(element.uses) > 0 ? Math.max(0, Number(element.uses) - spentCount(source, index)) : Infinity);
const indexedElementsOf = source => (Array.isArray(source.flags?.n5e?.rules) ? source.flags.n5e.rules : [])
  .map((e, index) => ({ e, index })).filter(({ e, index }) => e && typeof e === "object" && usesLeft(e, source, index) > 0);
const refOf = (e, source, index) => (Number(e.uses) > 0 ? { uuid: source.uuid, index, uses: Number(e.uses) } : null);

function sourceOptions(base, source) {
  const o = new Set(base);
  if ( source.system?.equipped ) o.add("item:equipped");
  if ( source.type ) o.add(`item:type:${source.type}`);
  return o;
}

/**
 * Every element that applies to this roll, with the label to show:
 *   - self: the roller's own sources (elements bound to an action or a trigger excluded);
 *   - against: the target's sources with direction "against" (predicates read from the target's side);
 *   - extra: elements already chosen for this roll from its action card ({element, label}).
 * @returns {{element: object, label: string}[]}
 */
export function gatherElements(actor, spec = {}, target = null, extra = []) {
  const names = selectorNames(spec);
  const out = [];
  // STD6d: a level-scaled value ("lvl(6:2,10:4,18:6)") is read at its owner's level.
  const leveled = (element, owner, source = null) => (typeof element.value === "string" && /^(lvl|mod|ranks)\(/.test(element.value)
    ? { ...element, value: elementValue(element.value, owner, source) } : element);
  const mine = rollOptions(actor, spec, target);
  for ( const source of ruleSources(actor) ) {
    if ( source.flags?.n5e?.ruleToggle?.enabled === false ) continue;
    const opts = sourceOptions(mine, source);
    for ( const { e: raw, index } of indexedElementsOf(source) ) {
      // EFF2: "{choice:flag}" reads the source's stored choice.
      const element = withChoices(raw, source);
      if ( !actsFromActor(element) || !selects(element, names) || !testPredicate(element.predicate, opts) ) continue;
      out.push({ element: leveled(element, actor, source), label: element.label || source.name, ref: refOf(element, source, index) });
    }
  }
  if ( target ) {
    const theirs = rollOptions(target, spec, actor);
    for ( const source of ruleSources(target) ) {
      if ( source.flags?.n5e?.ruleToggle?.enabled === false ) continue;
      const opts = sourceOptions(theirs, source);
      for ( const { e: element, index } of indexedElementsOf(source) ) {
        if ( element.direction !== "against" || element.on || !selects(element, names) || !testPredicate(element.predicate, opts) ) continue;
        out.push({ element: leveled(element, target, source), label: element.label || source.name, ref: refOf(element, source, index) });
      }
    }
  }
  for ( const x of extra ?? [] ) {
    if ( x?.element && selects(x.element, names) && testPredicate(x.element.predicate, mine) ) out.push({ element: x.element, label: x.label || x.element.label || "Action effect" });
  }
  return out;
}

/**
 * The non-numeric effects of the elements on a roll (STD1): automatic results, a reroll, the crit
 * range, dice changes, extra damage, damage handling, added condition ranks, notes.
 */
export function contextualRoll(actor, spec = {}, target = null, extra = []) {
  const out = { autoFail: [], autoSucceed: [], reroll: null, critRange: 0, maximizeDice: 0, minimumDie: 0,
    rerollBelow: 0, critAbilityMod: 0, maximizeAfter: 0, damage: [], handling: null, addRanks: 0, notes: [], sources: [], substitute: null, alterations: [] };
  for ( const { element: e, label } of gatherElements(actor, spec, target, extra) ) {
    switch ( e.key ) {
      // DMG2: changes to the damage you deal.
      case "damageAlteration": out.alterations.push({ from: e.from ?? "", to: e.to ?? "", dieSize: Math.trunc(Number(e.dieSize) || 0), keyword: e.keyword ?? "", label }); break;
      // ROLL2: "treat the d20 as {value}". A required one wins over an offered one; then the highest value.
      case "substituteRoll": {
        const value = Math.min(20, Math.max(0, Math.trunc(Number(e.value) || 0)));
        if ( !value ) continue;
        const next = { value, label, optional: !!e.optional };
        const cur = out.substitute;
        if ( !cur || (cur.optional && !next.optional) || (cur.optional === next.optional && value > cur.value) ) out.substitute = next;
        break;
      }
      case "autoFail": out.autoFail.push(label); break;
      case "autoSucceed": out.autoSucceed.push(label); break;
      case "reroll": out.reroll ??= { mode: ["lower", "higher", "keep"].includes(e.mode) ? e.mode : "keep", label }; break;
      case "critRange": out.critRange += Math.max(0, Math.trunc(Number(e.value) || 0)); break;
      case "maximizeDice": out.maximizeDice += Math.max(0, Math.trunc(Number(e.value) || 0)); break;
      case "minimumDie": out.minimumDie = Math.max(out.minimumDie, Math.trunc(Number(e.value) || 0)); break;
      case "rerollBelow": out.rerollBelow = Math.max(out.rerollBelow, Math.trunc(Number(e.value) || 0)); break;
      case "maximizeAfter": out.maximizeAfter += Math.max(0, Math.trunc(Number(e.value) || 0)); break;
      case "critAbilityMod": out.critAbilityMod += Math.max(0, Math.trunc(Number(e.value) || 0)); break;
      case "damage": if ( e.formula ) out.damage.push({ formula: String(e.formula), type: e.damageType ?? "", label, ...(e.optional ? { optional: true } : {}) }); break;
      case "damageHandling": out.handling = mergeHandling(out.handling, e); break;
      case "addRanks": out.addRanks += Math.trunc(Number(e.value) || 0); break;
      case "note": out.notes.push(`${label}: ${e.text ?? ""}`.trim()); break;
      default: continue;
    }
    out.sources.push(label);
  }
  return out;
}

/**
 * STD6d maximizeAfter: the bonus from counting the `count` lowest dice of a rolled formula as their
 * maximum (the roller picks after seeing the roll, so the lowest give the most). dice: [{faces, result}].
 */
/**
 * ROLL2: the limited-use elements a made roll spent: every matching one with `uses`, except modifiers the roller
 * unticked and an offered substitute that wasn't taken. @returns {{uuid, index, uses}[]}
 */
export function spentByRoll(gathered = [], { removedLabels = [], substituteTaken = true } = {}) {
  return gathered.filter(g => g.ref && !(g.element.key === "modifier" && removedLabels.includes(g.label))
    && !(g.element.key === "substituteRoll" && g.element.optional && !substituteTaken)).map(g => g.ref);
}

/** ROLL2: the update for one source after spending: {"flags.n5e.spent": {...}}. */
export function spendUpdate(source, indexes = []) {
  const spent = { ...(source?.flags?.n5e?.spent ?? {}) };
  for ( const i of indexes ) spent[i] = (Number(spent[i]) || 0) + 1;
  return { "flags.n5e.spent": spent };
}

export function maximizeAfterBonus(dice, count) {
  return dice.map(d => d.faces - d.result).filter(g => g > 0).sort((a, b) => b - a).slice(0, Math.max(0, count)).reduce((t, g) => t + g, 0);
}

/** Combine damage handling: any element can turn a flag on; the lowest DR multiplier wins. */
export function mergeHandling(into, e) {
  const h = into ?? { ignoreResistance: false, immunityAsResistance: false, drMultiplier: 1 };
  if ( e.ignoreResistance ) h.ignoreResistance = true;
  if ( e.resistAll ) h.resistAll = true;
  if ( e.immunityAsResistance ) h.immunityAsResistance = true;
  const m = Number(e.drMultiplier);
  if ( Number.isFinite(m) && m >= 0 ) h.drMultiplier = Math.min(h.drMultiplier, m);
  return h;
}

/** STD4: attacks per Attack action from elements: {base, implements, notes}. */
export function attackElements(actor) {
  let base = 1, implementsN = 1;
  const notes = [];
  for ( const source of ruleSources(actor) ) {
    for ( const e of elementsOf(source) ) {
      if ( e.key !== "attacks" || !actsFromActor(e) ) continue;
      const n = Math.max(1, Math.trunc(Number(e.value) || 1));
      if ( e.implementsOnly ) implementsN = Math.max(implementsN, n);
      else base = Math.max(base, n);
      if ( e.text ) notes.push(e.text);
    }
  }
  return { base, implements: Math.max(base, implementsN), notes };
}

/** STD4: skills that may replace Initiative ({skills, text, label} merged from elements, or null). */
export function initiativeChoices(actor) {
  const skills = [], texts = [], labels = [];
  for ( const source of ruleSources(actor) ) {
    for ( const e of elementsOf(source) ) {
      if ( e.key !== "initiativeOptions" ) continue;
      for ( const k of e.skills ?? [] ) if ( !skills.includes(k) ) skills.push(k);
      if ( e.text ) texts.push(e.text);
      labels.push(e.label || source.name);
    }
  }
  return skills.length ? { skills, text: texts.join(" "), label: labels.join(", ") } : null;
}

/** STD3: may cost reductions apply to this creature's casts? (A costReduction element of 0 says no.) */
export function costReductionAllowed(actor) {
  return !gatherElements(actor, { kind: "cast", type: "cast" }).some(g => g.element.key === "costReduction" && Number(g.element.value) === 0);
}

/**
 * Dice changes on a formula: the first `maximize` dice rolled at their maximum, every die at least
 * `minimum`, and dice showing `rerollBelow` or less rerolled once, keeping the new result (Foundry r<=n).
 */
export function shapeDice(formula, { maximize = 0, minimum = 0, rerollBelow = 0 } = {}) {
  let left = Math.max(0, maximize);
  let f = String(formula).replace(/(\d*)d(\d+)/g, (all, n, faces) => {
    const count = Number(n || 1);
    if ( !left ) return all;
    const max = Math.min(left, count);
    left -= max;
    const rest = count - max;
    return `${max * Number(faces)}${rest ? ` + ${rest}d${faces}` : ""}`;
  });
  if ( rerollBelow > 0 ) f = f.replace(/(\d*d\d+)(?![\dr])/g, `$1r<=${rerollBelow}`);
  if ( minimum > 1 ) f = f.replace(/(\d*d\d+)(?![\dm])/g, `$1min${minimum}`);
  return f;
}

/** Build facts for a particular roll; target facts must describe exactly one target. */
export function rollOptions(actor, spec = {}, target = null) {
  const options = new Set(["self", `kind:${spec.kind ?? "check"}`, `type:${spec.type ?? "custom"}`]);
  if ( spec.key ) options.add(`key:${spec.key}`);
  if ( spec.scope ) options.add(`scope:${spec.scope}`);
  // ENG1d: at half HP or less ("self:bloodied"; Battle Medic heals then).
  const hp = actor?.system?.hp;
  if ( hp?.max > 0 && hp.value <= hp.max / 2 ) options.add("self:bloodied");
  // ENG1d: a ranged attack (weapon or jutsu) answers to "attack:ranged".
  if ( spec.kind === "attack" && spec.ranged ) options.add("attack:ranged");
  // AMP1c: the ability a check or save uses ("ability:str"), and "ability:tai" / "ability:nin" /
  // "ability:gen" when it is that discipline's ability (Battle Trance: checks and saves with your
  // Taijutsu ability).
  const ab = spec.type === "skill" ? actor?.system?.skills?.[spec.key]?.ability : ["save", "ability"].includes(spec.type) ? spec.key : null;
  if ( ab ) {
    options.add(`ability:${ab}`);
    for ( const d of ["nin", "tai", "gen"] ) if ( actor?.system?.disciplines?.[d]?.ability === ab ) options.add(`ability:${d}`);
  }
  // STD6d Weapon Specialist: a class's level-up options as facts, "option:<key>:<value>" (the Weapon
  // Focus group: "option:weaponFocus:blade"; "Thrown/Ammunition" becomes "thrown-ammunition").
  for ( const item of list(actor?.items).filter(i => i.type === "class") ) {
    for ( const adv of list(item.system?.advancement) ) {
      if ( adv?.type !== "option" || !adv.key ) continue;
      for ( const v of list(adv.chosen) ) options.add(`option:${adv.key}:${String(v).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`);
    }
  }
  // STD6b: facts the roll carries (the weapon's groups and properties, weapon:stance, attack:opportunity).
  for ( const fact of list(spec.facts) ) if ( typeof fact === "string" && fact ) options.add(fact);
  const addActor = (a, prefix) => {
    for ( const status of list(a?.statuses) ) options.add(`${prefix}:status:${status}`);
    for ( const effect of list(a?.effects).filter(e => e.active !== false && !e.disabled && !e.isSuppressed) ) {
      const state = effect.flags?.n5e?.state;
      if ( state ) options.add(`${prefix}:state:${state}`);
      const tracker = effect.flags?.n5e?.tracker?.kind;
      if ( tracker ) options.add(`${prefix}:tracker:${tracker}`);
    }
    if ( Number(a?.system?.combat?.fury) > 0 ) options.add(`${prefix}:state:furious`);
  };
  addActor(actor, "self");
  if ( target ) { options.add("target"); addActor(target, "target"); }
  // STD4: the active stance, by identifier (or its name made into one): "self:stance:<id>".
  const stanceId = actor?.system?.combat?.activeStance;
  const stance = stanceId ? list(actor.items).find(i => i.id === stanceId) : null;
  if ( stance ) options.add(`self:stance:${stance.system?.identifier || String(stance.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`);
  return options;
}

/** Empty predicates match; all/any/not support nested predicates. Malformed input fails closed. */
export function testPredicate(predicate, options) {
  if ( typeof predicate === "string" ) return options.has(predicate);
  if ( Array.isArray(predicate) ) return predicate.every(p => testPredicate(p, options));
  if ( !predicate || typeof predicate !== "object" ) return predicate === undefined;
  if ( Object.keys(predicate).some(k => !["all", "any", "not"].includes(k)) ) return false;
  for ( const key of ["all", "any", "not"] ) {
    if ( key in predicate && !Array.isArray(predicate[key]) ) return false;
  }
  return (predicate.all ?? []).every(p => testPredicate(p, options))
    && (!predicate.any || predicate.any.some(p => testPredicate(p, options)))
    && !(predicate.not ?? []).some(p => testPredicate(p, options));
}

/** Applicable sources, including transferred item effects only once through allApplicableEffects. */
export function ruleSources(actor) {
  const items = list(actor?.items).filter(i => i.type !== "stance" || actor.system?.combat?.activeStance === i.id);
  const effects = actor?.allApplicableEffects ? list(actor.allApplicableEffects())
    : [...list(actor?.effects), ...items.flatMap(i => list(i.effects).filter(e => e.transfer))];
  return [...items, ...effects.filter(e => e.active !== false && !e.disabled && !e.isSuppressed)];
}

/** Sheet toggles use item/effect flags, avoiding a separate actor flag map that can become stale. */
export function ruleToggles(actor) {
  return ruleSources(actor).flatMap(source => {
    const toggle = source.flags?.n5e?.ruleToggle;
    return toggle ? [{ uuid: source.uuid, label: toggle.label || source.name, enabled: toggle.enabled !== false }] : [];
  });
}

/** Numeric modifiers and save-tier shifts for this roll, with labels for each source. */
export function contextualModifiers(actor, spec, target = null, extra = []) {
  const parts = [];
  let shift = spec.kind === "save" ? Number(actor?.system?.saveTierShift) || 0 : 0;
  // King 2026-11-16 (Bless): roll bonuses from effects (n5e.attack.* dice, n5e.save.*, n5e.check.*,
  // n5e.initiative): a number, or dice rolled with the roll.
  for ( const b of actor?.system?.modifiers?.rollBonus ?? [] ) {
    if ( !rollBonusApplies(b.selector, spec, actor) ) continue;
    if ( b.dice ) parts.push({ label: b.label, value: 0, dice: b.dice });
    else if ( b.value ) parts.push({ label: b.label, value: b.value });
  }
  for ( const { element, label } of gatherElements(actor, spec, target, extra) ) {
    if ( !["modifier", "degreeShift"].includes(element.key) ) continue;
    // A "Bonus or penalty" rule can be dice ("1d4", "-1d4").
    if ( element.key === "modifier" && /^[+-]?\d*d\d+$/i.test(String(element.value ?? "").replace(/\s+/g, "")) ) {
      parts.push({ label, value: 0, dice: String(element.value).replace(/\s+/g, "") });
      continue;
    }
    const value = Number(element.value);
    if ( !Number.isFinite(value) ) continue;
    if ( element.key === "degreeShift" ) {
      if ( spec.kind === "save" ) shift += Math.trunc(value);
    } else if ( value ) parts.push({ label, value });
  }
  return { parts, bonus: parts.reduce((sum, p) => sum + p.value, 0), shift };
}

/**
 * Does a roll bonus's selector cover this roll? "attack", "attack:<scope>", "save", "save:<ability>",
 * "check" (ability and skill checks), "check:<ability>" (that ability's checks and its skills),
 * "initiative".
 */
export function rollBonusApplies(selector, spec = {}, actor = null) {
  const [base, sub] = String(selector ?? "").split(":");
  if ( base === "initiative" ) return spec.kind === "initiative" || spec.type === "initiative" || !!spec.initiative;
  if ( base === "attack" ) return spec.kind === "attack" && (!sub || spec.scope === sub);
  if ( base === "save" ) return spec.kind === "save" && (!sub || spec.key === sub);
  if ( base === "check" ) {
    if ( spec.kind !== "check" ) return false;
    if ( !sub ) return true;
    if ( spec.type === "ability" ) return spec.key === sub;
    if ( spec.type === "skill" ) return (actor?.system?.skills?.[spec.key]?.ability) === sub;
    return false;
  }
  return false;
}

/**
 * Advantage and disadvantage from rule elements ({key: "advantage"|"disadvantage", selector,
 * predicate, label}). Advantage applies to any dice roll (King 2026-11-13): d20s, damage, healing,
 * recovery and other dice. Selectors use the same matching as modifiers, plus "<kind>:<damage type>"
 * for named damage dice ("damage:fire"): only the dice a source names get it. With v2 directions, an
 * element on the target ("against") or on the action card ("imposed", via extra) counts too.
 * @returns {{advantage: string[], disadvantage: string[]}}
 */
export function contextualAdvantage(actor, spec, target = null, extra = []) {
  const out = { advantage: [], disadvantage: [] };
  for ( const { element, label } of gatherElements(actor, spec, target, extra) ) {
    if ( ["advantage", "disadvantage"].includes(element.key) ) out[element.key].push(label);
    if ( element.key === "noAdvantage" ) out.blocked = true;
  }
  if ( out.blocked ) out.advantage = [];
  delete out.blocked;
  return out;
}

/** Keep the higher total with advantage, the lower with disadvantage (King: reroll the whole roll). */
export function keptIndex(totals, mode) {
  if ( totals.length < 2 || mode === "normal" ) return 0;
  return mode === "advantage" ? (totals[1] > totals[0] ? 1 : 0) : (totals[1] < totals[0] ? 1 : 0);
}

/** Copy a spec; never mutate prepared actor data or count a contextual modifier twice. */
export function contextualSpec(actor, spec, target = null, extra = []) {
  const modifiers = contextualModifiers(actor, spec, target, extra);
  const parts = spec.breakdown?.parts?.map(p => ({ ...p })) ?? [{ label: "Base", value: spec.bonus ?? 0, base: true }];
  parts.push(...modifiers.parts);
  const bonus = (spec.bonus ?? 0) + modifiers.bonus;
  return { ...spec, bonus, degreeShift: modifiers.shift,
    breakdown: { label: spec.label, total: bonus, parts } };
}
