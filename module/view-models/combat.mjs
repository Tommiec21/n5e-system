/**
 * Combat tab view model: every option the character has in a fight, plus the trackers
 * (Chain, concentration and upkeep, stance, Combo/Finisher). Pure, tested in Node.
 * Phase 6 trackers: Fury, 8-Inner Gates, Marks, Amps. The active stance shows its strikes.
 *
 * Layout (templates/actor/character/combat.hbs): action economy row, trackers (each hidden until
 * relevant), Basic Combat (core actions, strikes, features, items), one group per discipline the
 * character knows jutsu in, then Skill Actions. Every action is a "pill" (see pill()) whose hover
 * tooltip is the full rules text.
 * A new tracker: write a xxxVM(actor) function next to the others, add it to combatVM's return,
 * and add its block to the trackers section of combat.hbs, shown with {{#if vm.xxx.show}}.
 */
import { t as tr } from "../i18n.mjs";
import { triggersFor } from "../rules/triggers.mjs";
import { abilities, skills, toolkits, disciplines, ranks as rankDefs, dcTables } from "../config/core.mjs";
import { coreActions, activationTypes } from "../config/combat.mjs";
import { skillActions, skillActionTiers } from "../config/character.mjs";
import { esc, glyph, pips, signed } from "./common.mjs";
import { skillActionPenalty } from "../rules/skill-actions.mjs";
import { WEAPON_SKILL_ACTIONS } from "../rules/skill-resolution.mjs";
const weaponPropLabel = p => p.charAt(0).toUpperCase() + p.slice(1);
import { rankValue } from "../rules/progression.mjs";
import { rule } from "../rules-settings.mjs";
import { unarmedSpec, isUnarmedStrike } from "../rules/unarmed.mjs";
import { canDualWieldLight } from "../rules/weapon-properties.mjs";
import { attacksPerAction } from "../rules/features.mjs";
import { furyMax, gateLimit, jutsuTrackers, usesStamina } from "../rules/trackers.mjs";
import { innerGates } from "../config/combat.mjs";
import { ampCardsFor, ampTypeLabel, ampEffectView, ampDefFor } from "../rules/amp-cards.mjs";
import { n5eConfig } from "../rules/host.mjs";
import { resolveFormula } from "../rules/unarmed.mjs";
import { colorKeys, pillGradient } from "../rules/jutsu-colors.mjs";
import { jutsuColors } from "../config/jutsu-colors.mjs";

/** The jutsu color key (NPCUI1; LEFT1 P1 on the players' Combat tab too): action symbols, then keyword colors. */
export function jutsuLegend() {
  return {
    actions: [["action", "Action"], ["bonus", "Bonus Action"], ["reaction", "Reaction"], ["fullTurn", "Full Turn"], ["minute", "Minutes or longer"]]
      .map(([type, label]) => ({ label, svg: glyph({ type })?.svg ?? "" })),
    colors: Object.values(jutsuColors).map(c => ({ label: c.label, color: c.color }))
  };
}

// list(): schema set()/arr() fields are Sets after Foundry prepares them but arrays in JSON and tests;
// list() accepts both. flag(): reads flags.n5e.<key> from a real document or a plain test object.
const list = items => (Array.isArray(items) ? items : [...(items ?? [])]);
const ofType = (actor, ...types) => list(actor.items).filter(i => types.includes(i.type));
const flag = (doc, key) => (typeof doc.getFlag === "function" ? doc.getFlag("n5e", key) : doc.flags?.n5e?.[key]);

/** Economy rows, in turn order. */
const ECONOMY = [
  { key: "action", label: tr("N5E.Sheet.Actions", null, "Actions"), types: ["action", "fullTurn"] },
  { key: "bonus", label: tr("N5E.Sheet.BonusActions", null, "Bonus Actions"), types: ["bonus"] },
  { key: "reaction", label: tr("N5E.Sheet.Reactions", null, "Reactions"), types: ["reaction"] },
  { key: "other", label: tr("N5E.Sheet.FreeSpecial", null, "Free & Special"), types: ["free", "special", "move", "none"] }
];
// Activation types that belong on the Combat tab (long activations like "minute" and "hour" don't).
const COMBAT_ACTIVATIONS = new Set(["action", "fullTurn", "bonus", "reaction", "free", "special", "move"]);
const economyOf = type => ECONOMY.find(e => e.types.includes(type))?.key ?? "other";

/** Tooltip card: title, meta line, body. Body may be item HTML (trusted document content). */
export function tipHTML({ title, meta = [], body = "", footer = "" }) {
  const metaLine = meta.filter(Boolean).map(esc).join(" · ");
  return `<div class="n5e-tip"><b class="tt">${esc(title)}</b>${metaLine ? `<div class="tm">${metaLine}</div>` : ""}`
    + `${body ? `<div class="tb">${body}</div>` : ""}${footer ? `<div class="tf">${footer}</div>` : ""}</div>`;
}

// A clickable action. kind: core (combat action) | item (owned item) | skill (skill action);
// economy decides which row it sits in (Actions, Bonus Actions, Reactions, Free & Special).
/**
 * One action "pill". Fields the template reads (templates/parts/action-pill.hbs):
 *   kind ("core" | "item" | "skill"), id / key (what the click acts on), name, sub (small text after the
 *   name: dice, uses), cost, rank, badges [{key, label, on}], dim (unusable now), warn (why), tip (hover
 *   HTML), glyph (activation icon), economy (which row: action | bonus | reaction | other),
 *   concentration / concentrating (the ◯ toggle on concentration jutsu).
 */
const pill = (o) => ({
  badges: [], cost: "", sub: "", dim: false, warn: "", ...o,
  glyph: glyph(o.activation)?.svg ?? "",
  economy: economyOf(o.activation)
});

/** Split pills into economy rows (empty rows dropped). */
function byEconomy(pills) {
  return ECONOMY.map(e => ({ ...e, pills: pills.filter(p => p.economy === e.key) })).filter(r => r.pills.length);
}

/* -------------------------------------------- */
/*  Basic Combat                                */
/* -------------------------------------------- */

/**
 * Basic Combat: core actions (Dash, Dodge...), strikes (Unarmed + each equipped weapon), active
 * features, usable consumables, and skill actions usable in a fight (moved to their own group at the
 * end by combatVM). Skill actions show their tier penalty (rules/skill-actions.mjs) when the
 * skillActionPenalties rule is on.
 */
function basicCombat(actor) {
  const sys = actor.system;
  // The Unarmed Strike item is shown by the Unarmed Strike pill below, not as a weapon.
  const equippedWeapons = ofType(actor, "weapon").filter(w => w.system.equipped && !isUnarmedStrike(w));

  // King 2026-11-16: no generic Attack pill; the Strikes row (Unarmed Strike, each weapon) attacks.
  const core = Object.entries(coreActions).filter(([key]) => key !== "attack")
    .map(([key, a]) => pill({ kind: "core", key, name: a.label, activation: a.activation,
      tip: tipHTML({ title: a.label, meta: [activationTypes[a.activation]], body: esc(a.text) }) }));

  // Strikes: unarmed always, plus each equipped weapon.
  const u = unarmedSpec(actor);
  const attacks = attacksPerAction(actor);
  const strMod = u.mod; // Str, or Dex when Taijutsu use Dex (ATK1)
  // A summon fights with its stat block's strikes, not an Unarmed Strike (King 2026-11-25).
  const strikes = actor.flags?.n5e?.fromSummoner ? [] : [pill({ kind: "core", key: "unarmed", name: tr("N5E.Sheet.UnarmedStrike", null, "Unarmed Strike"), activation: "action",
    sub: `${u.die}${u.extra.map(d => `+${d}`).join("")} ${signed(strMod)}${attacks.base > 1 ? ` · ×${attacks.base}` : ""}`,
    tip: tipHTML({ title: tr("N5E.Sheet.UnarmedStrike", null, "Unarmed Strike"), meta: ["Attack", "Always proficient"],
      body: esc(`${u.formula} ${u.type}${u.source ? ` (${u.source})` : ""}. Counts as finesse for features; may use Dex if you can cast all Taijutsu with Dex.${attacks.text ? ` ${attacks.text}` : ""}`) }) })];
  // Each equipped weapon, plus its other ways to attack (ATK1): thrown, two hands (Versatile),
  // bonus action (Multiattack). A jammed Volatile weapon shows only Unjam.
  const lightPair = canDualWieldLight(equippedWeapons);
  for ( const w of equippedWeapons ) {
    const s = w.system;
    const props = s.properties ?? {};
    const types = [...(s.damage?.types ?? [])].join("/");
    const ranged = s.weaponType === "ranged";
    const reach = 5 + 5 * (Number(props.reach) || 0);
    const thrownRange = s.range?.normal ? `${s.range.normal}${s.range.long ? `/${s.range.long}` : ""} ft` : "";
    const tip = (meta, extra = "") => tipHTML({ title: w.name, meta: ["Attack", ...meta], body: `${extra}${s.description ?? ""}` });
    if ( w.flags?.n5e?.jammed ) {
      strikes.push(pill({ kind: "item", id: w.id, mode: "unjam", name: tr("N5E.Sheet.Unjam", { wName: w.name }, "Unjam {wName}"), activation: "action", sub: "jammed", warn: "warn",
        tip: tip(["Volatile"], "<p>Backfired: spend an Action to unjam it before attacking again.</p>") }));
      continue;
    }
    strikes.push(pill({ kind: "item", id: w.id, name: w.name, activation: "action", sub: s.damage?.die ?? "",
      tip: tip([ranged ? thrownRange : `Reach ${reach} ft`, `${s.damage?.die ?? ""} ${types}`.trim()]) }));
    if ( !ranged && "thrown" in props ) strikes.push(pill({ kind: "item", id: w.id, mode: "thrown", name: tr("N5E.Sheet.Thrown", { wName: w.name }, "{wName} (thrown)"),
      activation: "action", sub: thrownRange, tip: tip(["Thrown", thrownRange, `${s.damage?.die ?? ""} ${types}`.trim()]) }));
    if ( s.damage?.versatile ) strikes.push(pill({ kind: "item", id: w.id, mode: "twoHanded", name: tr("N5E.Sheet.TwoHands", { wName: w.name }, "{wName} (two hands)"),
      activation: "action", sub: s.damage.versatile, tip: tip(["Versatile", `${s.damage.versatile} ${types}`.trim()]) }));
    // FIN2a: Disarm and Trip properties replace one attack with a skill action.
    for ( const [prop, keys] of Object.entries(WEAPON_SKILL_ACTIONS) ) {
      if ( !(prop in props) ) continue;
      for ( const k of keys ) strikes.push(pill({ kind: "item", id: w.id, mode: `skill:${k}`, name: `${w.name} (${skillActions[k]?.label ?? k})`,
        activation: "action", sub: s.damage?.die ?? "", tip: tip([weaponPropLabel(prop), "In place of one attack"],
          `<p>Replace one attack with ${esc(skillActions[k]?.label ?? k)}. On a success, also deal the weapon's damage die.</p>`) }));
    }
    if ( lightPair && "light" in props ) strikes.push(pill({ kind: "item", id: w.id, mode: "light", name: tr("N5E.Sheet.LightExtraAttack", { wName: w.name }, "{wName} (Light extra attack)"),
      activation: "free", sub: s.damage?.die ?? "", tip: tip(["Light", "Once per turn, with the Attack action"],
        "<p>While dual-wielding Light weapons, make one extra attack with your off-hand weapon once per turn when you take the Attack action.</p>") }));
    if ( "multiattack" in props ) strikes.push(pill({ kind: "item", id: w.id, mode: "bonus", name: tr("N5E.Sheet.BonusAction", { wName: w.name }, "{wName} (bonus action)"),
      activation: "bonus", sub: s.damage?.die ?? "", tip: tip(["Multiattack", "No ability modifier on damage"]) }));
  }

  // Skill actions usable in a fight (action, bonus, reaction, move), with tier penalties.
  const skillPills = [];
  for ( const [key, a] of Object.entries(skillActions) ) {
    if ( a.nonCombat || !COMBAT_ACTIVATIONS.has(a.activation) ) continue;
    const sk = sys.skills?.[a.skill];
    if ( a.tier === "kit" ) {
      if ( !a.kit || !sys.tools?.[a.kit]?.isProficient || !sk?.isProficient ) continue;
    }
    const penalty = a.tier === "kit" || !rule("skillActionPenalties") ? 0 : skillActionPenalty(a.tier, { proficient: !!sk?.isProficient, masteryRank: sk?.mastery ?? 0 });
    const skillLabel = skills[a.skill]?.label ?? a.skill;
    const tierLabel = skillActionTiers[a.tier]?.label ?? a.tier;
    skillPills.push(pill({ kind: "skill", key, name: a.label, activation: a.activation === "move" ? "free" : a.activation,
      sub: penalty ? `${penalty}`.replace("-", "−") : "", warn: penalty ? "penalty" : "",
      tip: tipHTML({ title: a.label,
        meta: [skillLabel, tierLabel, a.tier === "kit" ? `${toolkits[a.kit]?.label ?? a.kit}, 1 Charge` : "",
          activationTypes[a.activation] ?? (a.activation === "move" ? "Part of your move" : "")],
        body: `<p><b>Roll:</b> ${esc(a.roll ?? "")}</p><p>${esc(a.text ?? "")}</p>`,
        footer: penalty ? esc(`${signed(penalty)} to this check: ${penalty === -5 ? "no Mastery rank" : "not proficient"} (penalties don't stack)`) : "" }) }));
  }

  // Active features and usable consumables.
  const featurePills = ofType(actor, "feat")
    .filter(i => i.system.featureType !== "passive" && COMBAT_ACTIVATIONS.has(i.system.activation?.type))
    .map(i => itemPill(i));
  const itemPills = ofType(actor, "consumable")
    .filter(i => COMBAT_ACTIVATIONS.has(i.system.activation?.type) && (i.system.quantity ?? 1) > 0)
    .map(i => itemPill(i, { sub: `×${i.system.quantity ?? 1}` }));

  return {
    key: "basic", label: tr("N5E.Sheet.BasicCombat", null, "Basic Combat"),
    sections: [
      { key: "core", label: tr("N5E.Sheet.Actions", null, "Actions"), pills: core },
      { key: "strikes", label: tr("N5E.Sheet.Strikes", null, "Strikes"), pills: strikes },
      { key: "features", label: tr("N5E.Sheet.Tabs.features", null, "Features"), pills: featurePills },
      { key: "items", label: tr("N5E.Sheet.Items", null, "Items"), pills: itemPills },
      ...byEconomy(skillPills).map(r => ({ key: `skills-${r.key}`, label: tr("N5E.Sheet.Skill", { rLabel: r.label }, "Skill {rLabel}"), pills: r.pills, skill: true }))
    ].filter(s => s.pills.length)
  };
}

/**
 * Pill for a feature or consumable: uses left as "n/max" (dimmed at 0). With the Stamina rule on, a
 * feat whose uses come from Stamina shows the Stamina pool instead ("2/3 St").
 */
function itemPill(i, extra = {}) {
  const s = i.system;
  if ( usesStamina(i) ) {
    const st = i.actor?.system?.resources?.stamina;
    return pill({ kind: "item", id: i.id, name: i.name, activation: s.activation?.type ?? "action",
      sub: st ? `${st.value}/${st.maxValue} St` : "", dim: (st?.value ?? 0) <= 0,
      tip: tipHTML({ title: i.name, meta: [activationTypes[s.activation?.type], "Uses Stamina"], body: s.description ?? "" }), ...extra });
  }
  const max = s.uses?.maxValue ?? 0;
  const left = max ? Math.max(0, max - (s.uses.spent ?? 0)) : null;
  return pill({
    kind: "item", id: i.id, name: i.name, activation: s.activation?.type ?? "action",
    sub: left != null ? `${left}/${max}` : "", dim: left === 0,
    tip: tipHTML({ title: i.name, meta: [activationTypes[s.activation?.type], left != null ? `${left}/${max} uses` : ""], body: s.description ?? "" }),
    ...extra
  });
}

/* -------------------------------------------- */
/*  Jutsu groups                                */
/* -------------------------------------------- */

/**
 * Pill for a jutsu: rank, live cost (after effects), badges (Combo, Finisher — lit when a Combo is
 * armed —, Chain, Clash, Conc.), dimmed when it can't be cast now (not enough CP, missing affinity).
 * The tooltip carries the full text plus Chain 1-3, Finisher and Overcharge riders.
 */
export function jutsuPill(actor, i, { comboReady } = {}) {
  const s = i.system;
  const live = s.live ?? {};
  const kw = s.keywords instanceof Set ? s.keywords : new Set(s.keywords ?? []);
  const cost = live.cost ?? s.cost?.value ?? 0;
  const badges = [];
  if ( kw.has("combo") ) badges.push({ key: "combo", label: tr("N5E.Sheet.Combo2", null, "Combo") });
  const isFinisher = kw.has("finisher") || !!s.finisher?.text;
  if ( isFinisher ) badges.push({ key: "finisher", label: tr("N5E.Sheet.Finisher", null, "Finisher"), on: comboReady });
  if ( kw.has("chain") ) badges.push({ key: "chain", label: tr("N5E.Sheet.Chain", null, "Chain") });
  if ( kw.has("clash") ) badges.push({ key: "clash", label: tr("N5E.Sheet.Clash", null, "Clash") });
  if ( s.duration?.concentration ) badges.push({ key: "conc", label: tr("N5E.Sheet.Conc", null, "Conc.") });
  const cp = actor.system.cp?.value ?? 0;
  const affordable = s.cost?.mode !== "chakra" || cost <= cp;
  // LEFT1 P1 (King Q-L1): the NPC sheet's keyword gradient on every jutsu pill.
  const keys = colorKeys(s);
  return pill({
    kind: "item", id: i.id, name: i.name, activation: s.activation?.type ?? "action",
    colorKeys: keys, gradient: pillGradient(keys), style: `background: ${pillGradient(keys)}`,
    rank: s.rank, cost: s.cost?.mode === "chakra" ? `${cost} CP` : (s.cost?.text || ""),
    badges, dim: !affordable || live.castable === false,
    warn: !affordable ? "Not enough chakra" : (live.castable === false ? "Missing affinity" : ""),
    concentration: !!s.duration?.concentration,
    concentrating: list(actor.system.combat?.concentrating).includes(i.id),
    tip: tipHTML(jutsuTipParts(actor, i))
  });
}

/**
 * A jutsu's hover card parts (title, meta line, text with Chain/Finisher/Overcharge, keywords). The
 * Combat tab, the Jutsu tab and the jutsu window (workflow/cast.mjs) all use it.
 */
export function jutsuTipParts(actor, i) {
  const s = i.system;
  const live = s.live ?? {};
  const kw = s.keywords instanceof Set ? s.keywords : new Set(s.keywords ?? []);
  const cost = live.cost ?? s.cost?.value ?? 0;
  const disc = disciplines[s.group ?? s.discipline]?.label ?? s.discipline;
  const hit = live.attack != null ? `${signed(live.attack)} hit · DC ${live.dc}` : "";
  const rider = (label, html) => (html ? `<p><b>${esc(label)}.</b></p>${html}` : "");
  const chainHTML = [1, 2, 3].map(n => rider(`Chain ${n}`, s.chainEffects?.[n])).join("");
  return {
    title: i.name,
    meta: [`${s.rank}-Rank ${disc}`, activationTypes[s.activation?.type], s.cost?.mode === "chakra" ? `${cost} CP` : s.cost?.text,
      s.duration?.concentration ? "Concentration" : "", hit],
    body: (s.description ?? "") + chainHTML + rider("Finisher", s.finisher?.text) + rider("Overcharge", s.overcharge?.text),
    footer: [...kw].map(k => esc(globalThis.CONFIG?.N5E?.keywords?.[k]?.label ?? k)).join(", ")
  };
}

/**
 * One group per discipline (Ninjutsu, Genjutsu, Taijutsu, Bukijutsu), jutsu sorted by rank then name
 * and split into economy rows. Empty groups are dropped by combatVM. Bukijutsu use Taijutsu numbers.
 */
function jutsuGroups(actor, state) {
  const rankOrder = Object.keys(rankDefs);
  const all = ofType(actor, "jutsu").sort((a, b) =>
    (rankOrder.indexOf(a.system.rank) - rankOrder.indexOf(b.system.rank)) || a.name.localeCompare(b.name));
  return [["nin", "Ninjutsu"], ["gen", "Genjutsu"], ["tai", "Taijutsu"], ["buki", "Bukijutsu"]].map(([key, label]) => {
    const pills = all.filter(i => (i.system.group ?? i.system.discipline) === key).map(i => jutsuPill(actor, i, state));
    const castKey = key === "buki" ? "tai" : key;
    const d = actor.system.disciplines?.[castKey];
    return { key, label, sub: d ? `${signed(d.attack)} hit · DC ${d.dc}` : "", rows: byEconomy(pills), empty: !pills.length };
  });
}

/* -------------------------------------------- */
/*  Trackers                                    */
/* -------------------------------------------- */

/**
 * Concentration tracker: the jutsu concentrated on (system.combat.concentrating, item ids in the order
 * they started), each one's upkeep (half the CP paid when cast, flags.n5e.concentrationPaid; Efficient
 * = 0), the total vs current CP, and the damage-check DC (base + ranks of everything concentrated on).
 * Shown when concentrating, or when the character knows any concentration jutsu.
 */
function concentrationVM(actor) {
  const sys = actor.system;
  const paidMap = flag(actor, "concentrationPaid") ?? {};
  const ids = list(sys.combat?.concentrating);
  const rows = ids.map(id => {
    const i = list(actor.items).find(x => x.id === id);
    if ( !i ) return { id, name: tr("N5E.Sheet.MissingJutsu", null, "Missing jutsu"), rank: "", upkeep: 0, missing: true };
    const kw = i.system.keywords instanceof Set ? i.system.keywords : new Set(i.system.keywords ?? []);
    const paid = paidMap[id] ?? i.system.live?.cost ?? i.system.cost?.value ?? 0;
    const efficient = kw.has("efficient");
    return { id, name: i.name, rank: i.system.rank, paid, efficient, stable: kw.has("stable"),
      upkeep: efficient ? 0 : Math.floor(paid / 2) };
  });
  const upkeep = rows.reduce((t, r) => t + r.upkeep, 0);
  const rankSum = rows.reduce((t, r) => t + (r.rank ? rankValue(r.rank) : 0), 0);
  const base = sys.concentration?.dcBase ?? dcTables?.concentration?.base ?? 15;
  const max = sys.concentration?.max ?? 2;
  const cp = sys.cp?.value ?? 0;
  const knowsAny = ofType(actor, "jutsu").some(i => i.system.duration?.concentration);
  return {
    show: rows.length > 0 || knowsAny,
    rows, used: rows.length, max, slots: pips(rows.length, max),
    upkeep, short: upkeep > cp, cpAfter: Math.max(0, cp - upkeep),
    dc: base + rankSum, dcBase: base, rankSum
  };
}

/**
 * Chain tracker (Bukijutsu Chain 0-3): the current value and which known Chain jutsu have an effect at
 * exactly that value. Hidden until a Chain jutsu has been cast (chain.active) or the value is above 0.
 */
function chainVM(actor) {
  const sys = actor.system;
  const value = sys.combat?.chain?.value ?? 0;
  const chainJutsu = ofType(actor, "jutsu").filter(i => {
    const kw = i.system.keywords instanceof Set ? i.system.keywords : new Set(i.system.keywords ?? []);
    return kw.has("chain");
  });
  const atRank = value ? chainJutsu.filter(i => i.system.chainEffects?.[value]).map(i => ({ id: i.id, name: i.name })) : [];
  // Shown once a Chain jutsu has been cast (or the count was set by hand).
  return { show: !!sys.combat?.chain?.active || value > 0, value, boxes: pips(value, 3), atRank };
}

/**
 * Stance tracker: the active stance (system.combat.activeStance), its strikes' names available at the
 * character's level (posted as a card with buttons), and the other known stances to switch to.
 */
function stanceVM(actor) {
  const sys = actor.system;
  const stances = ofType(actor, "stance");
  const active = stances.find(s => s.id === sys.combat?.activeStance) ?? null;
  return {
    active: active ? { id: active.id, name: active.name, categories: [...(active.system.categories ?? [])].join(", "),
      strikes: list(active.system.activities).filter(a => !a.minLevel || (sys.level ?? 0) >= a.minLevel).map(a => a.label).filter(Boolean).join(", "),
      tip: tipHTML({ title: active.name, meta: [[...(active.system.categories ?? [])].join(", ")], body: active.system.description ?? "" }) } : null,
    others: stances.filter(s => s !== active).map(s => ({ id: s.id, name: s.name,
      tip: tipHTML({ title: s.name, meta: ["Switch: Bonus Action"], body: s.system.description ?? "" }) })),
    any: stances.length > 0
  };
}

/**
 * Combo / Finisher: when a Combo jutsu armed a Finisher this turn (flags.n5e.combo, cleared at turn
 * start), list the Finishers that can follow.
 */
function comboVM(actor, combo) {
  if ( !combo ) return { show: false, finishers: [] };
  const has = (i, k) => (i.system.keywords instanceof Set ? i.system.keywords : new Set(i.system.keywords ?? [])).has(k);
  const finishers = ofType(actor, "jutsu").filter(i => has(i, "finisher") || i.system.finisher?.text)
    .map(i => ({ id: i.id, name: i.name }));
  return { show: true, ready: true, name: combo.name, finishers };
}

/* -------------------------------------------- */
/*  Phase 6 trackers                            */
/* -------------------------------------------- */

// STD6f F-D2: does something the character has use this tracker? Its data says so
// (flags.n5e.trackers: ["fury"]), not its name or text.
const usesTracker = (actor, key) => list(actor.items).some(i => [].concat(i.flags?.n5e?.trackers ?? []).includes(key));

/** Fury tracker: value / max boxes; shown when Fury > 0, Fury's maximum is raised, or an item uses Fury. */
function furyVM(actor) {
  const value = actor.system.combat?.fury ?? 0;
  const max = furyMax(actor);
  return { show: value > 0 || max > 1 || usesTracker(actor, "fury"), value, max, boxes: pips(value, max),
    // STD6a: "gains Fury on weapon damage" is a trigger element (STD4): Binding Fury Stance's effect.
    binding: triggersFor(actor, "damageDealt", { spec: { kind: "damage", type: "damage", scope: "weapon" } }).some(t => t.element.pool === "fury") };
}

/**
 * 8-Inner Gates tracker: boxes 1..reachable (Gate 8 shown once Gate 7 is reachable), which are open
 * (the gates effect's flags.n5e.gates.n), and the next gate's button. Shown only with the feat.
 */
function gatesVM(actor) {
  const limit = gateLimit(actor);
  const effect = list(actor.effects).find(e => e.flags?.n5e?.gates);
  const open = effect?.flags.n5e.gates.n ?? 0;
  const top = Math.max(limit, open);
  if ( !top ) return { show: false };
  const gates = innerGates.filter(g => g.n <= Math.max(top, limit === 7 ? 8 : top))
    .map(g => ({ n: g.n, label: g.label, on: g.n <= open, tip: tipHTML({ title: tr("N5E.Sheet.Gate2", { gN: g.n, gLabel: g.label }, "Gate {gN}, {gLabel}"), meta: [g.requires], body: esc(g.text) }) }));
  const next = innerGates.find(g => g.n === open + 1);
  return { show: true, open, limit, gates, next: next && gates.some(g => g.n === next.n) ? { n: next.n, label: next.label } : null };
}

/** Marks tracker: concentrated jutsu that grant a Mark (config/combat.mjs marks), each with "Mark targets". */
function marksVM(actor) {
  const rows = list(actor.system.combat?.concentrating).map(id => list(actor.items).find(i => i.id === id)).filter(Boolean)
    .map(i => ({ item: i, mark: jutsuTrackers(i).mark })).filter(r => r.mark)
    .map(r => ({ id: r.item.id, name: r.item.name, label: r.mark.label, color: r.mark.color, text: r.mark.text }));
  return { show: rows.length > 0, rows };
}

/**
 * Amps panel (AMP1a): the active Amps (type, time left, switch on/off, End) and the Amp cards this
 * creature can start (Activate, uses, cooldown; drag onto a creature), and the Amp limit in force.
 */
export function ampsVM(actor, registry = n5eConfig().amps ?? {}, { worldTime = globalThis.game?.time?.worldTime ?? 0 } = {}) {
  // King 2026-11-16: the card's current name, and a hover listing what the Amp changes.
  const rows = list(actor.effects).filter(e => e.type === "amp").map(e => ({ id: e.id, ...ampEffectView(e, registry, n5eConfig()), disabled: !!e.disabled,
    type: ampTypeLabel(e.system?.ampType), typeKey: e.system?.ampType || "none", typeless: !e.system?.ampType, remaining: e.duration?.label ?? "", key: e.system?.key ?? "",
    // AMP1f (King Q-F9): a pick that can change while active (Score's tempo).
    canChange: !!ampDefFor(e, registry)?.choose?.changeable,
    // AMP1f batch 3 (King Q-F11): the card's buttons (Blade Heart: Parrying stance).
    buttons: (ampDefFor(e, registry)?.buttons ?? []).map((b, index) => ({ index, label: b.label, tip: [b.activation && `${b.activation[0].toUpperCase()}${b.activation.slice(1)}`, b.text].filter(Boolean).join(": ") })) }));
  const resolve = v => Number(resolveFormula(String(v), actor)) || 0;
  const available = ampCardsFor(actor, registry, { worldTime, resolve }).map(c => ({ ...c,
    cooling: c.cooldown > 0 ? `${Math.ceil(c.cooldown / 60)} min` : "", spent: !!c.uses && c.uses.left <= 0 }));
  const mode = rule("ampLimit");
  return { show: rows.length > 0 || available.length > 0, rows, available,
    limit: mode === "singleton" ? "Singleton: 1 per type" : mode === "ruleOfThree" ? "Rule of 3's: 3 active" : "" };
}

/* -------------------------------------------- */
/*  Entry                                       */
/* -------------------------------------------- */

/** Everything the Combat tab prints. */
export function combatVM(actor) {
  const combo = flag(actor, "combo") ?? null;
  const comboReady = !!combo;
  const basic = basicCombat(actor);
  const skillRows = basic.sections.filter(sec => sec.skill).map(sec => ({ ...sec, label: sec.label.replace(/^Skill /, "") }));
  basic.sections = basic.sections.filter(sec => !sec.skill);
  const used = flag(actor, "economy") ?? {};
  const economy = [["action", "Action"], ["bonus", "Bonus"], ["reaction", "Reaction"], ["special", "Special"], ["object", "Object"]]
    .map(([key, label]) => ({ key, label, used: !!used[key], glyph: glyph(key === "object" ? "free" : key)?.svg ?? "" }));
  return {
    economy: rule("actionEconomy") ? economy : [],
    chain: chainVM(actor),
    concentration: concentrationVM(actor),
    stance: stanceVM(actor),
    combo: comboVM(actor, combo),
    fury: furyVM(actor),
    gates: gatesVM(actor),
    marks: marksVM(actor),
    amps: ampsVM(actor),
    basic,
    // Only disciplines the character has jutsu in.
    jutsu: jutsuGroups(actor, { comboReady }).filter(g => !g.empty),
    legend: jutsuLegend(),
    skills: { key: "skills", label: tr("N5E.Sheet.SkillActions", null, "Skill Actions"), rows: skillRows },
    abilities: Object.keys(abilities)
  };
}
