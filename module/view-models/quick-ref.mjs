/**
 * QREF1 quick reference window (King 2026-12-24, docs/QREF1_SPEC.md): every feature, jutsu, strike and
 * usable item the character has, each as its name and one plain line (rules/quick-summary.mjs), with
 * how it is used and what it costs. Tabs match the HUD (view-models/token-hud.mjs TAB_ORDER).
 */
import { combatVM } from "./combat.mjs";
import { featureTab } from "./token-hud.mjs";
import { quickSummary } from "../rules/quick-summary.mjs";
import { effectiveActivities } from "../rules/activity-parse.mjs";
import { ranks as rankDefs } from "../config/core.mjs";
import { activationTypes } from "../config/combat.mjs";

export const QREF_TABS = Object.freeze([["strikes", "Strikes"], ["class", "Class"], ["clan", "Clan"], ["feats", "Feats"],
  ["nin", "Ninjutsu"], ["gen", "Genjutsu"], ["tai", "Taijutsu"], ["buki", "Bukijutsu"], ["items", "Items"]]);

const RANK_ORDER = Object.keys(rankDefs);
const COST_UNIT = { chakra: "CP", hp: "HP" };

/** A condition's or state's label by key (built-in, then clan-registered). */
export function effectLabel(key) {
  const N = globalThis.CONFIG?.N5E ?? {};
  return N.conditions?.[key]?.label ?? N.states?.[key]?.label ?? N.clanConditions?.[key]?.label ?? key;
}

function activationLabel(item) {
  const type = item.system?.activation?.type;
  if ( item.type === "feat" && (item.system?.featureType === "passive" || !type || type === "none") ) return "Passive";
  return activationTypes[type] ?? "";
}

function costLabel(item) {
  if ( item.type === "jutsu" ) {
    const c = item.system?.cost ?? {};
    if ( c.text && !c.value ) return c.text;
    return c.value ? `${c.value} ${COST_UNIT[c.mode] ?? c.mode ?? ""}`.trim() : "";
  }
  const max = Number(item.system?.uses?.maxValue ?? item.system?.uses?.max) || 0;
  if ( max ) return `${Math.max(0, max - (item.system.uses.spent ?? 0))}/${max} uses`;
  if ( item.type === "consumable" ) return `×${item.system?.quantity ?? 1}`;
  return "";
}

/** One row. usable: it has something to press (not passive). */
export function itemRow(item) {
  const { text, written } = quickSummary(item, effectiveActivities(item), effectLabel);
  const activation = activationLabel(item);
  const rank = item.type === "jutsu" && item.system?.rank ? `${item.system.rank}-Rank` : "";
  return { id: item.id, name: item.name, img: item.img, summary: text || "No summary yet.", written,
    meta: [rank, activation, costLabel(item)].filter(Boolean).join(" · "), usable: activation !== "Passive" };
}

const byName = (a, b) => a.name.localeCompare(b.name);

/**
 * @param {Actor} actor
 * @param {{tab?: string, combat?: object}} [state]   tab: "all" or a QREF_TABS key
 */
export function quickRefVM(actor, { tab = "all", combat = null } = {}) {
  const bins = new Map(QREF_TABS.map(([key, label]) => [key, { key, label, rows: [] }]));
  const items = [...(actor.items ?? [])];
  for ( const i of items.filter(x => x.type === "feat").sort(byName) ) bins.get(featureTab(i.system?.category)).rows.push(itemRow(i));
  const jutsu = items.filter(x => x.type === "jutsu")
    .sort((a, b) => (RANK_ORDER.indexOf(a.system.rank) - RANK_ORDER.indexOf(b.system.rank)) || byName(a, b));
  for ( const i of jutsu ) bins.get(i.system.group ?? i.system.discipline)?.rows.push(itemRow(i));
  for ( const i of items.filter(x => x.type === "consumable" && (x.system?.quantity ?? 1) > 0).sort(byName) ) bins.get("items").rows.push(itemRow(i));
  // Strikes come from the Combat tab, so the line matches what the attack rolls.
  const c = combat ?? combatVM(actor);
  const strikes = c?.basic?.sections?.find(s => s.key === "strikes")?.pills ?? [];
  bins.get("strikes").rows.push(...strikes.map(p => ({ id: p.id ?? "", key: p.key ?? "", kind: p.kind ?? "", mode: p.mode ?? "", name: p.name,
    summary: [p.sub, p.cost].filter(Boolean).join(" · ") || "Weapon attack", written: false, meta: "Attack", usable: true, strike: true })));
  const groups = [...bins.values()].filter(g => g.rows.length);
  const active = groups.find(g => g.key === tab) ?? null;
  return {
    name: actor.name,
    tabs: [{ key: "all", label: "All", count: groups.reduce((n, g) => n + g.rows.length, 0), active: !active },
      ...groups.map(g => ({ key: g.key, label: g.label, count: g.rows.length, active: g === active }))],
    sections: active ? [active] : groups,
    empty: !groups.length
  };
}
