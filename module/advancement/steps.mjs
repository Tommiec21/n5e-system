import { fullName } from "../rules/jutsu-names.mjs";
import { isFeatItem } from "../rules/keywords.mjs";
/**
 * Level-up steps (pure). Given a class (and its subclass, if chosen) and the level being gained,
 * list everything that level grants or asks for, in book order. The level-up dialog renders these;
 * the manager applies them. Modelled on dnd5e's Advancement, with N5e's rules:
 *   - HP/CP are fixed: 10 + die max + Con at 1st, die max + Con after (King's ruling).
 *   - ASI levels (4/8/12/16/19) give +1 ability, a feat, and a Mastery rank (skill or toolkit).
 *   - Jutsu Known increases are learned from the jutsu list, up to the class's highest rank.
 */
import { skills, toolkits, abilities, castingDisciplines, disciplines } from "../config/core.mjs";
import { disciplineAllowed } from "../rules/cast-discipline.mjs";
import { advancementAvailable } from "./eligibility.mjs";
import { asiParts } from "../rules/progression.mjs";
import { rule } from "../rules/settings.mjs";
import { learnedMode } from "../rules/jutsu-slots.mjs";

import { affinities, keywords as jutsuKeywords } from "../config/jutsu.mjs";

/** LEFT1 P5: the choices a trait pick offers (its listed values, or every value of that kind) with labels. */
export function traitOptions(key, values = []) {
  const pool = { skills, tools: toolkits, saves: abilities, affinity: affinities, keywords: jutsuKeywords }[key] ?? {};
  const keys = list(values).length ? list(values) : Object.keys(pool);
  const label = v => { const d = pool[v]; return (typeof d === "object" ? d?.label : d) ?? v; };
  return keys.map(v => ({ value: v, label: label(v) }));
}

/** LEFT1 P5: a Mastery target ("skill.dec", "save.con") in words. */
export function masteryLabel(target) {
  const [kind, key] = String(target).split(".");
  const pool = { skill: skills, tool: toolkits, save: abilities }[kind] ?? {};
  const name = pool[key]?.label ?? key;
  return kind === "save" ? `${name} saving throw` : name;
}

/**
 * LEFT1 P5 (King Q-L6: auto gained): a feature's own picks ("two toolkits of your choice", "Mastery in
 * two of these saves"): advancement entries on the feature (trait with a count, mastery with no fixed
 * target). Offered when the feature is gained (entries up to `level`) or when a later level reaches one.
 * The pick is stored as the entry's `chosen` on the feature; the actor pipeline reads it.
 * @param {object} item       the feature (owned, or a compendium doc being gained)
 * @param {number} level      the character level being reached
 * @param {object} o
 * @param {string} o.key      the item id (owned) or uuid (gained)
 * @param {boolean} o.gained  gained now: every entry up to `level`; owned: entries at exactly `level`
 */
export function featureChoiceSteps(item, level, { key, gained = false } = {}) {
  const out = [];
  for ( const adv of list(item?.system?.advancement) ) {
    if ( gained ? adv.level > level : adv.level !== level ) continue;
    if ( list(adv.chosen).length ) continue;
    const base = { id: `feat:${key}:${adv.id}`, advId: adv.id, origin: `feat:${key}`, ownerName: item.name, advLevel: adv.level,
      title: `${item.name}: ${adv.title || "choose"}`, requires: [] };
    if ( adv.type === "trait" && adv.count > 0 ) out.push({ ...base, type: "trait", key: adv.key, count: adv.count, options: traitOptions(adv.key, adv.uuids) });
    else if ( adv.type === "mastery" && !adv.key ) out.push({ ...base, type: "masteryChoice", count: adv.count || 1, targets: list(adv.uuids) });
  }
  return out;
}

const dieMax = die => Number(String(die ?? "").replace(/^\D*/, "")) || 0;
const list = v => (Array.isArray(v) ? v : [...(v ?? [])]);

/** Steps that come from an item's advancement array at one level. */
export function advancementSteps(item, level, origin) {
  const out = [];
  for ( const adv of list(item.system.advancement) ) {
    if ( adv.level !== level ) continue;
    if ( adv.branch && adv.branch !== item.system.branch ) continue;
    const base = { id: `${origin}:${adv.id}`, advId: adv.id, origin, ownerName: item.name, title: adv.title,
      advLevel: adv.level,
      requires: item.flags?.n5e?.advancementRequirements?.[adv.id] ?? [] };
    switch ( adv.type ) {
      case "feature":
        out.push({ ...base, type: "feature", uuids: list(adv.uuids) });
        break;
      case "itemChoice":
        out.push({ ...base, type: "itemChoice", uuids: list(adv.uuids), count: adv.count || 1, key: adv.key, swap: !!adv.swap });
        break;
      case "featChoice":
        out.push({ ...base, type: "featChoice", uuids: [], count: adv.count || 1, key: "free-feat" });
        break;
      case "option":
        out.push({ ...base, type: "option", count: adv.count || 1, key: adv.key,
          options: list(adv.uuids).map(v => ({ value: v, label: disciplines[v]?.label ?? v })) });
        break;
      case "trait":
        if ( adv.count > 0 ) {
          out.push({ ...base, type: "trait", key: adv.key, count: adv.count, options: traitOptions(adv.key, adv.uuids) });
        } else {
          out.push({ ...base, type: "grant", key: adv.key, values: list(adv.uuids) });
        }
        break;
      case "mastery":
        // A fixed target ("skill.nin": Scholar) is a grant; no key means the player picks one of their
        // proficient skills or toolkits (Hunter-Nin's 5th-level Mastery).
        if ( adv.key ) out.push({ ...base, type: "grant", key: "mastery", values: [adv.key] });
        else out.push({ ...base, type: "masteryChoice", count: adv.count || 1, targets: list(adv.uuids) });
        break;
      default:
        break;
    }
  }
  return out;
}

/**
 * Everything gaining `level` in `cls` grants.
 * @param {object} o
 * @param {object} o.actor          prepared actor (system.abilities, system.items via o.owned)
 * @param {object} o.cls            the class item (its levels may still be level - 1)
 * @param {object} [o.subclass]     the subclass item, if the character already has one
 * @param {number} o.level          class level being gained
 * @returns {object[]} steps
 */
export function stepsForLevel({ actor, cls, subclass = null, level }) {
  const sys = cls.system;
  const con = actor.system.abilities?.con?.mod ?? 0;
  const steps = [];

  // Hit and Chakra Points (informational: derived from level, never rolled).
  const first = level === 1 && (actor.system.level ?? 0) <= 1;
  steps.push({ id: "pools", type: "pools", title: "Hit Points and Chakra",
    hp: (first ? 10 : 0) + dieMax(sys.hitDie) + con, cp: (first ? 10 : 0) + dieMax(sys.chakraDie) + con,
    hitDie: sys.hitDie, chakraDie: sys.chakraDie });

  // 1st level: proficiencies the class asks you to pick.
  if ( level === 1 ) {
    // LVL1 L3: a fixed class proficiency the character already has from elsewhere (clan, background,
    // set by hand) becomes a pick of another one (any not already had).
    const other = otherProficiencies(actor, cls);
    const dupSkills = list(sys.skills?.fixed).filter(k => other.skills.has(k));
    const dupTools = list(sys.tools?.fixed).filter(k => other.tools.has(k));
    if ( dupSkills.length ) steps.push({ id: "class:skills:dup", type: "trait", key: "skills", title: "Replace duplicate skill proficiencies", count: dupSkills.length,
      fixed: dupSkills.map(k => `${skills[k]?.label ?? k} (already proficient)`),
      options: Object.keys(skills).filter(k => !other.skills.has(k) && !list(sys.skills?.fixed).includes(k)).map(k => ({ value: k, label: skills[k]?.label ?? k })) });
    if ( dupTools.length ) steps.push({ id: "class:tools:dup", type: "trait", key: "tools", title: "Replace duplicate toolkit proficiencies", count: dupTools.length,
      fixed: dupTools.map(k => `${toolkits[k]?.label ?? k} (already proficient)`),
      options: Object.keys(toolkits).filter(k => !other.tools.has(k) && !list(sys.tools?.fixed).includes(k)).map(k => ({ value: k, label: toolkits[k]?.label ?? k })) });
    const fixedSkills = list(sys.skills?.fixed);
    if ( sys.skills?.choose ) {
      const from = list(sys.skills.from).length ? list(sys.skills.from) : Object.keys(skills);
      steps.push({ id: "class:skills", type: "trait", key: "skills", title: "Skill proficiencies", count: sys.skills.choose,
        fixed: fixedSkills.map(k => skills[k]?.label ?? k),
        options: from.filter(k => !fixedSkills.includes(k)).map(k => ({ value: k, label: skills[k]?.label ?? k })) });
    }
    if ( sys.tools?.choose ) {
      const fixed = list(sys.tools.fixed);
      const from = list(sys.tools.from).length ? list(sys.tools.from) : Object.keys(toolkits);
      steps.push({ id: "class:tools", type: "trait", key: "tools", title: "Toolkit proficiencies", count: sys.tools.choose,
        fixed: fixed.map(k => toolkits[k]?.label ?? k),
        options: from.filter(k => !fixed.includes(k)).map(k => ({ value: k, label: toolkits[k]?.label ?? k })) });
    }
  }

  steps.push(...advancementSteps(cls, level, "class"));
  const clan = actor.items.find(i => i.type === "clan");
  if ( clan ) {
    const characterLevel = (actor.system.level ?? level) + Math.max(0, level - (cls.system.levels ?? level));
    if ( !(clan.flags?.n5e?.clanAppliedLevels ?? []).includes(characterLevel) ) steps.push(...advancementSteps(clan, characterLevel, "clan"));
  }

  // Subclass: chosen at subclassLevel; its own steps follow (the dialog adds them once one is picked).
  if ( level === sys.subclassLevel && !subclass ) {
    steps.push({ id: "class:subclass", type: "subclass", title: "Subclass", uuids: list(sys.subclasses), count: 1 });
  } else if ( subclass ) {
    steps.push(...advancementSteps(subclass, level, "subclass"));
  }

  // Ability Score Improvement / Feat / Mastery (split by the Gradual ability increases rule).
  const parts = asiParts(level, !!rule("gradualAbility"));
  if ( parts ) {
    steps.push({ id: "class:asi", type: "asi", parts,
      title: parts.ability && parts.feat ? "Ability Score Improvement / Feat" : parts.ability ? "Ability Score Improvement" : "Feat and Mastery",
      abilities: Object.entries(abilities).map(([k, a]) => ({ value: k, label: a.label,
        score: actor.system.abilities?.[k]?.value ?? 10, capped: (actor.system.abilities?.[k]?.value ?? 10) >= 20 })) });
  }

  // Jutsu Known (NT1): the class slots open at the new level, counting any left open from earlier levels.
  // Picked through the Jutsu Browser, never required to Apply.
  const known = list(sys.jutsuKnown);
  const gain = (known[level - 1] ?? 0) - (level > 1 ? known[level - 2] ?? 0 : 0);
  const classUsed = list(actor.items?.contents ?? actor.items).filter(i => i.type === "jutsu" && learnedMode(i) === "class").length;
  const open = Math.max(0, (known[level - 1] ?? 0) - classUsed);
  if ( open > 0 ) {
    steps.push({ id: "class:jutsu", type: "jutsu", title: "Learn jutsu", count: open, gain: Math.max(0, gain),
      carried: Math.max(0, open - Math.max(0, gain)), maxRank: sys.maxRank?.[level - 1] || null, sourceName: `${cls.name} ${level}` });
  }
  return steps.filter(step => advancementAvailable(step, actor));
}

/** LVL1 L3: skill and toolkit proficiencies the character has from anything but this class. */
export function otherProficiencies(actor, cls) {
  const out = { skills: new Set(), tools: new Set() };
  for ( const [k, v] of Object.entries(actor.system?.skills ?? {}) ) if ( v?.proficient ) out.skills.add(k);
  for ( const [k, v] of Object.entries(actor.system?.tools ?? {}) ) if ( v?.proficient ) out.tools.add(k);
  for ( const i of list(actor.items?.contents ?? actor.items) ) {
    if ( i === cls || i.id && i.id === cls?.id ) continue;
    const s = i.system ?? {};
    if ( i.type === "clan" ) [...list(s.skills?.fixed), ...list(s.skills?.chosen)].forEach(k => out.skills.add(k));
    if ( i.type === "background" ) { list(s.skills).forEach(k => out.skills.add(k)); if ( s.tool ) out.tools.add(s.tool); }
    if ( i.type === "feat" ) for ( const p of list(s.grants?.proficiencies) ) {
      const [kind, key] = String(p).split(".");
      if ( kind === "skill" ) out.skills.add(key);
      else if ( kind === "tool" ) out.tools.add(key);
    }
  }
  return out;
}

/** Steps a subclass adds when it is picked during this same level-up. */
export function subclassSteps(subclass, level) {
  return advancementSteps(subclass, level, "subclass");
}

/* -------------------------------------------- */
/*  Choice pools                                */
/* -------------------------------------------- */

const RANKS = ["E", "D", "C", "B", "A", "S"];

/**
 * Jutsu the character may learn now: at or below maxRank, keyword access satisfied (affinities, Hijutsu,
 * Kinjutsu excluded), not already known.
 * @param {object[]} jutsu       candidate jutsu documents
 * @param {object} o
 * @param {string} o.maxRank
 * @param {Set<string>} o.affinities   the character's affinities, including any gained this level
 * @param {Set<string>} o.known        names (lowercase) already known
 * @param {object} o.keywords          CONFIG.N5E.keywords
 * @param {string[]} [o.allowedDisciplines]  learning limit: learnable when any one listed discipline is
 *   allowed (multi-discipline jutsu, King 2026-11-13 decision 14); empty = no limit
 */
export function learnableJutsu(jutsu, { maxRank, affinities, known, keywords, clan = "", branch = "", allowedDisciplines = [] }) {
  const max = RANKS.indexOf(maxRank ?? "D");
  return jutsu.filter(j => {
    const s = j.system;
    if ( RANKS.indexOf(s.rank) > max ) return false;
    if ( known.has(fullName(j).toLowerCase()) ) return false;
    if ( !disciplineAllowed(j, allowedDisciplines) ) return false;
    const hijutsu = !!s.hijutsu?.clan || list(s.keywords).includes("hijutsu");
    if ( hijutsu && (!clan || s.hijutsu?.clan !== clan || (s.hijutsu.branch && s.hijutsu.branch !== branch)) ) return false;
    for ( const kw of list(s.keywords) ) {
      const def = keywords?.[kw];
      if ( !def ) continue;
      if ( def.affinity && !hijutsu && !affinities.has(def.affinity) ) return false;
      if ( kw === "kinjutsu" ) return false;
    }
    return true;
  }).sort((a, b) => (RANKS.indexOf(a.system.rank) - RANKS.indexOf(b.system.rank)) || a.name.localeCompare(b.name));
}

/** Feats a character may take at this level (level requirement only; prerequisites are shown to the player). */
export function eligibleFeats(feats, { level, owned, clan = "", all = false }) {
  // LVL1 L4 (King): with `all`, every feat not already owned (unmet prerequisites are grayed out, not hidden).
  return feats.filter(f => !owned.has(f.name.toLowerCase()) && isFeatItem(f)
    && (all || ((f.system.requirement?.level ?? 0) <= level && (!f.system.requirement?.clan || f.system.requirement.clan === clan))))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Mastery targets for the ASI rank: proficient skills and toolkits (KB: ASI Mastery goes to skills or toolkits only). */
export function masteryTargets(actor) {
  const out = [];
  for ( const [k, s] of Object.entries(actor.system.skills ?? {}) ) {
    if ( s.isProficient ) out.push({ value: `skill.${k}`, label: skills[k]?.label ?? k, rank: s.mastery ?? 0 });
  }
  for ( const [k, t] of Object.entries(actor.system.tools ?? {}) ) {
    if ( t.isProficient ) out.push({ value: `tool.${k}`, label: toolkits[k]?.label ?? k, rank: t.mastery ?? 0 });
  }
  return out;
}

/**
 * Is a set of selections complete? Returns a list of problems (empty = ready).
 * @param {object[]} steps
 * @param {Record<string, string[]|object>} sel
 * @param {Record<string, number>} [poolSizes]  how many options a step actually has (caps the count)
 */
export function validate(steps, sel, poolSizes = {}) {
  const problems = [];
  for ( const st of steps ) {
    const need = Math.min(st.count ?? 0, poolSizes[st.id] ?? Infinity);
    // NT1: jutsu slots never hold up Apply (open slots stay on the sheet).
    if ( ["itemChoice", "featChoice", "option", "trait", "subclass", "masteryChoice"].includes(st.type) ) {
      // LVL1 L2: each earlier pick switched out adds one pick (already counted in st.count by the window).
      const got = list(sel[st.id]).length;
      if ( got < need ) problems.push(`${st.title}: choose ${need - got} more`);
      if ( got > (st.count ?? 0) ) problems.push(`${st.title}: too many chosen`);
    } else if ( st.type === "asi" ) {
      const a = sel[st.id] ?? {};
      const parts = st.parts ?? { ability: true, feat: true, mastery: true };
      if ( parts.ability && !a.ability ) problems.push("Ability Score Improvement: pick an ability");
      if ( parts.mastery && !a.mastery && (poolSizes[`${st.id}:mastery`] ?? 1) > 0 ) problems.push(`${st.title}: pick a Mastery target`);
      if ( parts.feat && !a.feat && (poolSizes[`${st.id}:feat`] ?? 0) > 0 ) problems.push(`${st.title}: pick a feat`);
    }
  }
  return problems;
}

export { castingDisciplines };
