/**
 * MIG1c (docs/migration/MIG1C_SPEC.md): N5eB characters and NPCs → N5e 4.0. Pure planning; the Foundry
 * side (convert.mjs) creates the actors and levels characters with the system's own level-up steps.
 *
 * Characters (King 2026-12-28, a clean conversion): name, art, biography, ability scores, Ryo and owner
 * are kept; class, subclass and clan become their 4.0 versions with the 4.0 features for the level; HP
 * and chakra come from the 4.0 build. Everything else is recorded as leftovers (by category, for the
 * Conversion Notes, MIG1d), with the character's N5eB level-up history as readable lines.
 * NPCs and summons keep their numbers; their attacks and features become text features.
 */
import { matchKeys, normName } from "./names.mjs";
import { remapOwnership } from "./bundle.mjs";

const list = v => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : []);
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
/** N5eB skill keys → N5e 4.0 keys (Crafting has no 4.0 skill). */
export const SKILL_MAP = Object.freeze({ acr: "acr", ani: "ani", ath: "ath", dec: "dec", his: "his", ins: "ins", itm: "itm",
  inv: "inv", med: "med", nat: "nat", prc: "prc", prf: "prf", per: "per", slt: "slt", ste: "ste", sur: "sur", mar: "mar",
  ccl: "cha", nsh: "nin", ill: "ill", cra: null });
const ABILITY_LABEL = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
const SKILL_LABEL = { acr: "Acrobatics", ani: "Animal Handling", ath: "Athletics", dec: "Deception", his: "History", ins: "Insight",
  itm: "Intimidation", inv: "Investigation", med: "Medicine", nat: "Nature", prc: "Perception", prf: "Performance", per: "Persuasion",
  slt: "Sleight of Hand", ste: "Stealth", sur: "Survival", mar: "Martial Arts", ccl: "Chakra Control", nsh: "Ninshou", ill: "Illusions", cra: "Crafting" };

/** Categories of what doesn't translate, in the order the Conversion Notes list them. */
export const LEFTOVER_CATEGORIES = Object.freeze([
  ["jutsu", "Jutsu"], ["feats", "Feats"], ["items", "Items"], ["backgrounds", "Backgrounds"], ["classmods", "Class Mods"],
  ["features", "Class and clan features"], ["thirdParty", "Third party"]
]);
const ITEM_TYPES = new Set(["weapon", "equipment", "consumable", "tool", "loot", "container", "backpack"]);

const sourceOf = item => item?._stats?.compendiumSource ?? item?.flags?.core?.sourceId ?? "";
const isThirdParty = item => /^Compendium\.n5eb\.(t7|hb)-/.test(sourceOf(item));

/**
 * An N5e 4.0 document for an N5eB class, subclass or clan: the MIG1a map by compendium source first, then by name.
 * @param {object} item            the N5eB item
 * @param {{name, uuid}[]} pool    N5e documents of that type
 * @param {Record<string, {to}>} map  MIG1a entries
 */
export function findOurs(item, pool, map = {}) {
  if ( !item ) return null;
  const mapped = map[sourceOf(item)];
  if ( mapped?.approved ) { const hit = list(pool).find(o => o.uuid === mapped.to); if ( hit ) return hit; }
  const keys = new Set(matchKeys(item.name));
  return list(pool).find(o => matchKeys(o.name).some(k => keys.has(k))) ?? null;
}

/** Item names by id on an N5eB actor, and by compendium uuid. */
function nameIndex(actor) {
  const byId = new Map(), byUuid = new Map();
  for ( const i of list(actor.items) ) { byId.set(i._id, i.name); if ( sourceOf(i) ) byUuid.set(sourceOf(i), i.name); }
  return { byId, byUuid };
}

const hpText = v => (v === "max" ? "maximum" : v === "avg" ? "average" : Number.isFinite(Number(v)) ? `rolled ${v}` : String(v));

/**
 * The N5eB level-up history of a character as readable lines, by level (dnd5e advancement values on its
 * class, subclass and clan items). Lines: {level, source, text}, sorted by level.
 */
export function levelHistory(actor) {
  const { byId, byUuid } = nameIndex(actor);
  const nm = (id, uuid) => byId.get(id) ?? byUuid.get(uuid) ?? null;
  const names = added => Object.entries(added ?? {}).map(([id, uuid]) => nm(id, uuid)).filter(Boolean);
  const out = [];
  const push = (level, source, text) => { if ( text ) out.push({ level: Number(level) || 0, source, text }); };
  for ( const item of list(actor.items).filter(i => ["class", "subclass", "race", "background"].includes(i.type)) ) {
    for ( const adv of list(item.system?.advancement) ) {
      const v = adv.value ?? {};
      const title = adv.title || adv.type;
      switch ( adv.type ) {
        case "HitPoints":
        case "Chakra":
          for ( const [lvl, how] of Object.entries(v) ) push(lvl, item.name, `${adv.type === "HitPoints" ? "HP" : "Chakra"}: ${hpText(how)}`);
          break;
        case "ItemGrant": {
          const n = names(v.added);
          if ( n.length ) push(adv.level, item.name, `${title}: ${n.join(", ")}`);
          break;
        }
        case "ItemChoice":
          for ( const [lvl, added] of Object.entries(v.added ?? {}) ) {
            const n = names(added);
            if ( n.length ) push(lvl, item.name, `Chose ${title}: ${n.join(", ")}`);
          }
          for ( const [lvl, rep] of Object.entries(v.replaced ?? {}) ) {
            const old = nm(rep?.original, null);
            if ( old ) push(lvl, item.name, `Replaced ${old}`);
          }
          break;
        case "AbilityScoreImprovement": {
          if ( v.type === "feat" ) {
            const n = names(v.feat);
            push(adv.level, item.name, `Feat instead of ability increase${n.length ? `: ${n.join(", ")}` : ""}`);
          } else {
            const parts = Object.entries(v.assignments ?? {}).filter(([, n]) => n).map(([k, n]) => `+${n} ${ABILITY_LABEL[k] ?? k}`);
            if ( parts.length ) push(adv.level, item.name, `Ability increase: ${parts.join(", ")}`);
          }
          break;
        }
        case "Trait": {
          const chosen = list(v.chosen).map(traitLabel);
          if ( chosen.length ) push(adv.level, item.name, `${title}: ${chosen.join(", ")}`);
          break;
        }
        case "Subclass": {
          const n = nm(v.document, v.uuid);
          if ( n ) push(adv.level, item.name, `Subclass: ${n}`);
          break;
        }
        default: break;
      }
    }
  }
  return out.sort((a, b) => a.level - b.level);
}

/** "skills:ath" → "Athletics skill" and similar. */
function traitLabel(key) {
  const [kind, ...rest] = String(key).split(":");
  const k = rest.at(-1) ?? kind;
  if ( kind === "skills" ) return `${SKILL_LABEL[k] ?? k} skill`;
  if ( kind === "saves" ) return `${ABILITY_LABEL[k] ?? k} save`;
  if ( kind === "languages" ) return `${k} language`;
  if ( kind === "tool" || kind === "tools" ) return `${k} toolkit`;
  return k.replace(/[-_]/g, " ");
}

/** Which Conversion Notes category an N5eB item that doesn't translate belongs to (null: nothing to list). */
export function leftoverCategory(item, { classOk = true, clanOk = true, classmodIds = new Set() } = {}) {
  if ( ["class", "subclass", "race"].includes(item.type) ) return null;
  if ( isThirdParty(item) ) return "thirdParty";
  if ( item.type === "spell" ) return "jutsu";
  if ( item.type === "background" ) return "backgrounds";
  if ( item.type === "classmod" ) return "classmods";
  if ( ITEM_TYPES.has(item.type) ) return "items";
  if ( item.type === "feat" ) {
    const origin = String(item.flags?.dnd5e?.advancementOrigin ?? "").split(".")[0];
    if ( origin && classmodIds.has(origin) ) return "classmods";
    const kind = item.system?.type?.value ?? "";
    if ( kind === "background" ) return "backgrounds";
    // Class and clan features are rebuilt from 4.0; listed only when there is no 4.0 class or clan.
    if ( kind === "class" || kind === "subclass" ) return classOk ? null : "features";
    if ( kind === "race" ) return clanOk ? null : "features";
    return "feats";
  }
  return "items";
}

/**
 * Everything MIG1c needs to rebuild one character.
 * @param {object} actor   N5eB character (bundle)
 * @param {object} ctx     {users (bundle), ids (old → new user ids), ours {classes, subclasses, clans: [{name, uuid}]}, map}
 */
export function characterPlan(actor, { ids = {}, ours = {}, map = {} } = {}) {
  const items = list(actor.items);
  const first = type => items.find(i => i.type === type) ?? null;
  const cls = first("class"), sub = first("subclass"), clan = first("race");
  const level = Math.max(1, Math.min(20, items.filter(i => i.type === "class").reduce((n, i) => n + (Number(i.system?.levels) || 0), 0) || 1));
  const to = { class: findOurs(cls, ours.classes, map), subclass: findOurs(sub, ours.subclasses, map), clan: findOurs(clan, ours.clans, map) };
  const classmodIds = new Set(items.filter(i => i.type === "classmod").map(i => i._id));
  const classOk = !!to.class, clanOk = !!to.clan;
  const leftovers = Object.fromEntries(LEFTOVER_CATEGORIES.map(([k]) => [k, []]));
  for ( const item of items ) {
    const cat = leftoverCategory(item, { classOk, clanOk, classmodIds });
    if ( cat ) leftovers[cat].push({ name: item.name, type: item.type, source: sourceOf(item), quantity: item.system?.quantity ?? null });
  }
  const sys = actor.system ?? {};
  const abilities = Object.fromEntries(ABILITIES.map(k => [k, { value: clampScore(sys.abilities?.[k]?.value) }]));
  return {
    id: actor._id, name: actor.name, level,
    n5eb: { class: cls?.name ?? "", subclass: sub?.name ?? "", clan: clan?.name ?? "" },
    to, missing: [!cls ? null : to.class ? null : "class", !sub ? null : to.subclass ? null : "subclass", !clan ? null : to.clan ? null : "clan"].filter(Boolean),
    history: levelHistory(actor),
    leftovers,
    data: {
      _id: actor._id, name: actor.name, type: "character", img: actor.img, folder: actor.folder ?? null, sort: actor.sort ?? 0,
      ownership: remapOwnership(actor.ownership, ids),
      prototypeToken: tokenData(actor.prototypeToken, actor),
      system: { abilities, currency: { ryo: Math.max(0, Number(sys.currency?.ryo) || 0) }, details: { biography: sys.details?.biography?.value ?? "", age: String(sys.details?.age ?? "") } },
      flags: { n5e: { abilityBase: { method: "manual", scores: Object.fromEntries(ABILITIES.map(k => [k, abilities[k].value])) } } }
    }
  };
}

const clampScore = v => Math.max(0, Math.min(30, Math.round(Number(v) || 10)));

/** The prototype token's look (texture, size, name, disposition, link), not its dnd5e bars or flags. */
export function tokenData(token, actor) {
  const t = token ?? {};
  return {
    name: t.name ?? actor.name, displayName: t.displayName ?? 0, actorLink: t.actorLink ?? actor.type === "character",
    disposition: t.disposition ?? (actor.type === "character" ? 1 : -1), width: t.width ?? 1, height: t.height ?? 1,
    lockRotation: !!t.lockRotation, rotation: t.rotation ?? 0, alpha: t.alpha ?? 1, randomImg: !!t.randomImg,
    texture: { src: t.texture?.src ?? actor.img, scaleX: t.texture?.scaleX ?? 1, scaleY: t.texture?.scaleY ?? 1, tint: t.texture?.tint ?? null }
  };
}

/** A number from an N5eB formula such as "17 + @details.cr" (only + and - of numbers and known references). */
export function formulaNumber(formula, refs = {}) {
  const text = String(formula ?? "").replace(/@([\w.]+)/g, (_, path) => (path in refs ? String(refs[path]) : "0"));
  if ( !/^[\d\s+\-.]+$/.test(text) || !text.trim() ) return null;
  const parts = text.replace(/\s+/g, "").match(/[+-]?[\d.]+/g) ?? [];
  return parts.reduce((n, p) => n + Number(p), 0);
}

/** One line of an N5eB attack's numbers: "Melee attack +13 · 3d6 + 9 bludgeoning". */
export function attackLine(item) {
  const sys = item.system ?? {};
  const lines = [];
  for ( const act of list(sys.activities) ) {
    const bits = [];
    if ( act.type === "attack" ) {
      const kind = act.attack?.type?.value ? `${act.attack.type.value[0].toUpperCase()}${act.attack.type.value.slice(1)} attack` : "Attack";
      const bonus = act.attack?.bonus;
      bits.push(bonus !== undefined && bonus !== "" ? `${kind} +${String(bonus).replace(/^\+/, "")}` : kind);
    }
    if ( act.type === "save" ) {
      const abil = list(act.save?.ability).map(a => ABILITY_LABEL[a] ?? a).join(" or ");
      bits.push(`${abil || "Saving"} save${act.save?.dc?.formula ? ` DC ${act.save.dc.formula}` : ""}`);
    }
    const dmg = list(act.damage?.parts).map(damageText).filter(Boolean);
    if ( dmg.length ) bits.push(dmg.join(" + "));
    if ( act.type === "heal" && act.healing ) bits.push(`Heals ${damageText(act.healing)}`);
    if ( bits.length ) lines.push(bits.join(" · "));
  }
  // Older N5eB items keep the numbers on the item itself.
  if ( !lines.length ) {
    const dmg = list(sys.damage?.parts).map(p => (Array.isArray(p) ? `${p[0]}${p[1] ? ` ${p[1]}` : ""}` : damageText(p))).filter(Boolean);
    const bits = [];
    if ( sys.actionType && ["mwak", "rwak", "msak", "rsak"].includes(sys.actionType) ) bits.push(`${sys.actionType.startsWith("m") ? "Melee" : "Ranged"} attack${sys.attack?.bonus ? ` +${sys.attack.bonus}` : ""}`);
    if ( sys.save?.ability ) bits.push(`${ABILITY_LABEL[sys.save.ability] ?? sys.save.ability} save${sys.save.dc ? ` DC ${sys.save.dc}` : ""}`);
    if ( dmg.length ) bits.push(dmg.join(" + "));
    if ( bits.length ) lines.push(bits.join(" · "));
  }
  return lines.join("<br>");
}

function damageText(p) {
  if ( !p ) return "";
  const dice = p.custom?.enabled ? p.custom.formula : p.number && p.denomination ? `${p.number}d${p.denomination}` : "";
  const bonus = p.bonus ? `${dice ? " + " : ""}${String(p.bonus).replace(/^\+/, "")}` : "";
  const types = list(p.types).join(" or ");
  return `${dice}${bonus}${types ? ` ${types}` : ""}`.trim();
}

/** An N5eB item on an NPC as a 4.0 text feature (description kept; numbers on top). */
export function textFeature(item) {
  const desc = item.system?.description?.value ?? "";
  const numbers = attackLine(item);
  const strike = list(item.system?.activities).some(a => a.type === "attack") || ["mwak", "rwak"].includes(item.system?.actionType) || item.type === "weapon";
  return {
    name: item.name, type: "feat", img: item.img,
    system: { category: strike ? "npcStrikes" : "npcAbilities", description: `${numbers ? `<p><strong>${numbers}</strong></p>` : ""}${desc}` },
    flags: { n5e: { n5ebImport: { id: item._id, type: item.type, textFeature: true } } }
  };
}

/** Everything MIG1c needs to rebuild one NPC (player-style build, N5eB numbers kept). */
export function npcPlan(actor, { ids = {} } = {}) {
  const sys = actor.system ?? {};
  const cr = Number(sys.details?.cr) || 0;
  const level = Math.max(0, Math.min(30, Math.round(cr)));
  const refs = { "details.cr": cr, ...Object.fromEntries(ABILITIES.map(k => [`abilities.${k}.mod`, Math.floor(((Number(sys.abilities?.[k]?.value) || 10) - 10) / 2)])) };
  const ac = sys.attributes?.ac ?? {};
  const acValue = Number.isFinite(Number(ac.flat)) && ac.flat !== null ? Number(ac.flat) : formulaNumber(ac.formula, refs);
  const hpMax = Number(sys.attributes?.hp?.max) || null;
  const cpMax = Number(sys.attributes?.chakra?.max) || null;
  const move = sys.attributes?.movement ?? {};
  const skills = {};
  for ( const [key, s] of Object.entries(sys.skills ?? {}) ) if ( SKILL_MAP[key] && Number(s?.value) > 0 ) skills[SKILL_MAP[key]] = { proficient: true };
  const saves = Object.fromEntries(ABILITIES.map(k => [k, { proficient: !!sys.abilities?.[k]?.proficient }]));
  const rank = String(sys.details?.rank ?? "").replace(/rank$/i, "").toUpperCase();
  const features = list(actor.items).map(textFeature);
  return {
    id: actor._id, name: actor.name, level, features: features.map(f => f.name),
    data: {
      _id: actor._id, name: actor.name, type: "npc", img: actor.img, folder: actor.folder ?? null, sort: actor.sort ?? 0,
      ownership: remapOwnership(actor.ownership, ids), prototypeToken: tokenData(actor.prototypeToken, actor),
      system: {
        abilities: Object.fromEntries(ABILITIES.map(k => [k, { value: clampScore(sys.abilities?.[k]?.value) }])),
        saves, skills,
        hp: { value: Number(sys.attributes?.hp?.value) || hpMax || 1, temp: 0 },
        ...(cpMax ? { cp: { value: Number(sys.attributes?.chakra?.value) || cpMax, temp: 0 } } : {}),
        hpMax, cpMax,
        attributes: { ac: acValue !== null ? { calc: "flat", flat: acValue } : { calc: "default" } },
        traits: { speed: { walk: num(move.walk, 30), climb: num(move.climb), swim: num(move.swim), fly: num(move.fly), burrow: num(move.burrow), hover: !!move.hover } },
        details: {
          build: "character", level, biography: sys.details?.biography?.value ?? "",
          ...(["E", "D", "C", "B", "A", "S"].includes(rank) ? { rank } : {}),
          affiliation: String(sys.details?.affiliation ?? ""), creatureType: normName(sys.details?.type?.value ?? "humanoid") || "humanoid"
        }
      },
      items: features,
      flags: { n5e: { n5ebImport: { id: actor._id, collection: "actors", npc: true, cr } } }
    }
  };
}

const num = (v, d = 0) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.max(0, Number(v)) : d);
