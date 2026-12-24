/**
 * HUD1: the N5e token action HUD (King 2026-12-24, docs/HUD1_SPEC.md). What the HUD prints for one
 * character, built from the Combat tab's own view model (combatVM) and the sheet rail (railVM), so the
 * HUD and the sheet always offer the same options with the same costs, tooltips and dimming.
 *
 *   groups   tabs/sections: Actions, Strikes, Features, Items, then one per discipline
 *   byCost   the same options by what they cost this turn: Action, Bonus, Reaction, Free & Special
 *   slots    the hotbar's order: strikes, jutsu, features, items, then core actions (10 a page)
 *
 * The layouts (HUD_LAYOUTS) differ only in placement; the theme comes from the character's sheet
 * design (designOf), so a Glass sheet gets a Glass HUD.
 */
import { combatVM } from "./combat.mjs";
import { railVM } from "./character.mjs";

/** The layouts the HUD offers (client setting "tokenHudLayout"). */
export const HUD_LAYOUTS = Object.freeze({
  bar: "Command bar (bottom)",
  radial: "Hand-sign radial (around the token)",
  dock: "Side dock (right, by action cost)",
  hotbar: "Smart hotbar (bottom, numbered slots)",
  fan: "Scroll fan (bottom, cards)",
  strip: "Dossier strip (top)"
});

/** Seconds in a round (King 2026-12-24: 1 round = 6 seconds). */
export const ROUND_SECONDS = 6;

/**
 * Rounds left on an effect, from its duration (Foundry's {type, remaining}): seconds become rounds
 * (rounded up), turn-based durations are already in rounds. null when it has no limit.
 */
export function roundsLeft(duration) {
  const left = Number(duration?.remaining);
  if ( !Number.isFinite(left) || left <= 0 ) return null;
  if ( duration.type === "seconds" ) return Math.ceil(left / ROUND_SECONDS);
  if ( duration.type === "turns" ) return Math.ceil(left);
  return null;
}

/** Positions of n buttons on a ring of radius r around the token (first at the top, clockwise). */
export function ringPositions(n, r = 175) {
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, n);
    return { x: Math.round(r * Math.cos(a)), y: Math.round(r * Math.sin(a)) };
  });
}

/** The fan's tilt and drop for card i of n (outer cards tilt up to 14° and sit lower). */
export function fanSpread(n) {
  return Array.from({ length: n }, (_, i) => {
    const t = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
    return { rot: Math.round(t * Math.min(14, 2 * n)), drop: Math.round(Math.abs(t) * Math.min(28, 3 * n)) };
  });
}

/** Rows of the cost view, in turn order. */
export const COST_ROWS = Object.freeze([["action", "Action"], ["bonus", "Bonus action"], ["reaction", "Reaction"], ["other", "Free & special"]]);

const ECONOMY_KEY = { action: "action", bonus: "bonus", reaction: "reaction" };

/** The sheet design a character uses ("default" for the base sheet), read from its sheet class. */
export function designOf(actor) {
  try { return actor?.sheet?.constructor?.DESIGN ?? "default"; } catch { return "default"; }
}

/** The HUD root's theme classes: the sheet's own scope, so its colours and fonts apply. */
export function themeClasses(design) {
  return ["n5e-v2", design && design !== "default" ? `n5e-design-${design}` : "", design && design !== "default" ? "n5e-design" : ""].filter(Boolean);
}

/**
 * Groups, cost rows and hotbar slots from a combatVM-shaped object.
 * @param {{basic: {sections: object[]}, jutsu: object[]}} combat
 */
export function hudGroups(combat) {
  const sections = combat?.basic?.sections ?? [];
  const groups = sections.filter(s => s.pills?.length).map(s => ({ key: s.key, label: s.label, pills: s.pills }));
  for ( const g of combat?.jutsu ?? [] ) {
    const pills = (g.rows ?? []).flatMap(r => r.pills ?? []);
    if ( pills.length ) groups.push({ key: g.key, label: g.label, sub: g.sub ?? "", pills, jutsu: true });
  }
  const byCost = COST_ROWS.map(([key, label]) => ({ key, label,
    pills: groups.filter(g => g.key !== "core").flatMap(g => g.pills).filter(p => (ECONOMY_KEY[p.economy] ?? "other") === key) }))
    .filter(r => r.pills.length);
  const order = ["strikes", ...groups.filter(g => g.jutsu).map(g => g.key), "features", "items", "core"];
  const slots = order.flatMap(k => groups.find(g => g.key === k)?.pills ?? []);
  return { groups, byCost, slots };
}

/** Split slots into hotbar pages of 10, numbered 1–9, 0. */
export function hotbarPages(slots, size = 10) {
  const pages = [];
  for ( let i = 0; i < slots.length; i += size ) pages.push(slots.slice(i, i + size).map((p, n) => ({ ...p, slotKey: String((n + 1) % 10) })));
  return pages.length ? pages : [[]];
}

const pips = (value, max) => Array.from({ length: max }, (_, i) => ({ on: i < value }));

/**
 * Everything the HUD prints for one character.
 * @param {Actor} actor
 * @param {{layout?: string, tab?: string, page?: number, more?: boolean, combat?: object}} [state]
 */
export function hudVM(actor, { layout = "bar", tab = null, page = 0, more = false, combat = null } = {}) {
  const c = combat ?? combatVM(actor);
  const r = railVM(actor);
  const { groups, byCost, slots } = hudGroups(c);
  const activeTab = groups.find(g => g.key === tab) ?? groups.find(g => g.key === "strikes") ?? groups[0] ?? null;
  const pages = hotbarPages(slots);
  const pageIndex = Math.min(Math.max(0, page), pages.length - 1);
  const wof = Math.max(0, Math.min(3, Number(actor.system?.willOfFire?.value) || 0));
  const design = designOf(actor);
  const shown = HUD_LAYOUTS[layout] ? layout : "bar";
  return {
    layout: shown, is: { [shown]: true },
    design, theme: themeClasses(design).join(" "),
    name: r.name, img: r.img, level: r.level,
    hp: r.hp, cp: r.cp, ac: r.ac.value, dr: r.dr.value, speed: r.speed.value,
    willOfFire: { value: wof, pips: pips(wof, 3) },
    stance: r.stance,
    // King 2026-12-24: the character's class and clan resources (the sheet rail's pools), when it has any.
    pools: (r.resources ?? []).filter(x => x.kind === "pool").map(x => ({ id: x.id, label: x.label, value: x.value, max: x.max, pct: x.pct ?? 0, note: x.note ?? "" })),
    conditions: r.conditions.map(x => ({ id: x.id, label: x.label, ranks: x.ranked ? x.ranks : null, summary: x.summary })),
    concentration: (c.concentration?.rows ?? []).map(x => x.name),
    // King 2026-12-24: one chip per Amp, its time left in rounds.
    amps: { rows: (c.amps?.rows ?? []).map(a => {
      const rounds = roundsLeft(actor.effects?.get?.(a.id)?.duration);
      return { id: a.id, name: a.name ?? a.label ?? "Amp", rounds: rounds == null ? "" : `${rounds} rd`, tip: a.tip ?? "" };
    }), limit: c.amps?.limit ?? "" },
    economy: c.economy ?? [],
    groups: groups.map(g => ({ ...g, active: g === activeTab })),
    activeTab,
    byCost,
    pages: pages.map((p, i) => ({ index: i, label: String(i + 1), active: i === pageIndex })),
    slots: pages[pageIndex], multiPage: pages.length > 1,
    strip: { first: slots.slice(0, 6), rest: slots.slice(6), more: !!more && slots.length > 6 },
    radial: (() => { const pos = ringPositions(groups.length); return groups.map((g, i) => ({ key: g.key, label: g.label, count: g.pills.length, active: g === activeTab, ...pos[i] })); })(),
    fan: (() => {
      const row = byCost.find(r => r.key === tab) ?? byCost[0] ?? { key: "", pills: [] };
      const spread = fanSpread(row.pills.length);
      return { key: row.key, filters: byCost.map(r => ({ key: r.key, label: r.label, count: r.pills.length, active: r === row })),
        cards: row.pills.map((p, i) => ({ ...p, ...spread[i] })) };
    })(),
    empty: !groups.length
  };
}
