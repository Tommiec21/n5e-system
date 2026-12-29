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
import { glyph } from "./common.mjs";
import { effectLabel } from "./quick-ref.mjs";
import { quickSummary, plainText } from "../rules/quick-summary.mjs";
import { effectiveActivities } from "../rules/activity-parse.mjs";
import { combatVM } from "./combat.mjs";
import { railVM } from "./character.mjs";

/** The layouts the HUD offers (client setting "tokenHudLayout"). */
export const HUD_LAYOUTS = Object.freeze({
  bar: "Command bar (bottom)",
  radial: "Hand-sign radial (around the token)",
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

/**
 * HUDFIX1 (King 2026-12-29: "a player's radial HUD has overlapping windows, blocking their view"):
 * where the radial's two panels go so they stay on screen and off each other and the ring.
 *   token     {x, y}  the token's centre on screen.
 *   vitals    {w, h}  the stats panel's size; list {w, h} the action list's size.
 *   view      {left, top, right, bottom}  the free screen area (inside the scene controls and sidebar).
 *   clear     how far from the token's centre the ring's buttons reach.
 * Order of choice: stats left and list right of the ring; both on the side with room (list next to
 * the ring); stacked on the roomier side (stats above, list below). Each panel is kept inside the view.
 * Returns screen positions {vitals: {left, top}, list: {left, top, maxHeight}}.
 */
export function radialPanelLayout({ token, vitals, list, view, clear = 240, gap = 12 }) {
  const roomL = token.x - clear - view.left, roomR = view.right - (token.x + clear);
  const clampX = (x, w) => Math.max(view.left, Math.min(x, view.right - w));
  const clampY = (y, h) => Math.max(view.top, Math.min(y, view.bottom - h));
  const sideTop = h => clampY(token.y - 120, h);
  const leftOf = (edge, w) => edge - w, rightOf = edge => edge;
  const out = (vx, vy, lx, ly, maxHeight = null) => ({
    vitals: { left: Math.round(clampX(vx, vitals.w)), top: Math.round(vy) },
    list: { left: Math.round(clampX(lx, list.w)), top: Math.round(ly), maxHeight }
  });
  const ringL = token.x - clear, ringR = token.x + clear;
  // 1. Stats left, list right.
  if ( roomL >= vitals.w && roomR >= list.w ) {
    return out(leftOf(ringL, vitals.w), sideTop(vitals.h), rightOf(ringR), sideTop(list.h));
  }
  // 2. Both on one side, the list next to the ring.
  if ( roomR >= vitals.w + gap + list.w ) {
    return out(ringR + list.w + gap, sideTop(vitals.h), ringR, sideTop(list.h));
  }
  if ( roomL >= vitals.w + gap + list.w ) {
    return out(ringL - list.w - gap - vitals.w, sideTop(vitals.h), ringL - list.w, sideTop(list.h));
  }
  // 3. Stacked on the roomier side: stats above, list below; the list shrinks to fit the height.
  const right = roomR >= roomL;
  const w = Math.max(vitals.w, list.w);
  const x = right ? ringR : ringL - w;
  const avail = view.bottom - view.top;
  const listH = Math.max(120, Math.min(list.h, avail - vitals.h - gap));
  const total = vitals.h + gap + listH;
  const top = Math.max(view.top, Math.min(token.y - total / 2, view.bottom - total));
  return out(x, top, x, top + vitals.h + gap, listH < list.h ? listH : null);
}

/**
 * HUDFIX (King 2026-12-29): where a dragged, resized smart hotbar sits, kept on screen.
 * saved {left, bottom, width}: what the player chose (any may be missing); height: the bar's own height.
 */
export function hotbarPlacement(saved = {}, { height = 0, winW, winH }) {
  const out = {};
  const clamp = (v, lo, hi) => Math.round(Math.max(lo, Math.min(v, Math.max(lo, hi))));
  if ( Number.isFinite(saved.width) ) out.width = clamp(saved.width, 520, winW - 16);
  if ( Number.isFinite(saved.left) ) out.left = clamp(saved.left, 4, winW - (out.width ?? 520) - 12);
  if ( Number.isFinite(saved.bottom) ) out.bottom = clamp(saved.bottom, 4, winH - height - 4);
  return out;
}

/**
 * HUDFIX (King 2026-12-29): rule text for a scroll-fan card. Only whole sentences (or whole " · " parts)
 * that fit in max characters; nothing is cut off, and nothing is added when even the first doesn't fit.
 */
export function cardText(text, max = 100) {
  const src = String(text ?? "").trim();
  const sep = src.includes(" · ") ? " · " : " ";
  const bits = sep === " " ? src.split(/(?<=[.!?])\s+/) : src.split(sep);
  let out = "";
  for ( const bit of bits ) {
    const next = out ? `${out}${sep}${bit}` : bit;
    if ( next.length > max || bit.endsWith("…") ) break;
    out = next;
  }
  return out;
}

/** A non-jutsu card's text: the item's one-line summary, else the action's own rule text from its tooltip. */
function fanText(actor, pill) {
  const item = pill.id ? actor.items?.get?.(pill.id) : null;
  if ( item?.type === "jutsu" ) return "";
  if ( item ) return cardText(quickSummary(item, effectiveActivities(item), effectLabel).text);
  const body = String(pill.tip ?? "").replace(/<b class="tt">[\s\S]*?<\/b>/, "").replace(/<div class="(tm|tf)">[\s\S]*?<\/div>/g, "")
    .replace(/<p><b>Roll:<\/b>[\s\S]*?<\/p>/, "");
  return cardText(plainText(body));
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

/** Where a feature goes: its item's category (classFeature, clanFeature...; CONFIG.N5E.featureKinds). */
export function featureTab(category) {
  if ( category === "classFeature" || category === "classFeatureOption" ) return "class";
  if ( category === "clanFeature" || category === "clanFeatureOption" ) return "clan";
  return "feats";
}

/** The tabs, in the sheet's order (King 2026-12-24: every layout gets every tab). */
export const TAB_ORDER = Object.freeze([["core", "Actions"], ["strikes", "Strikes"], ["class", "Class"], ["clan", "Clan"], ["feats", "Feats"],
  ["items", "Items"], ["skills", "Skills"], ["nin", "Ninjutsu"], ["gen", "Genjutsu"], ["tai", "Taijutsu"], ["buki", "Bukijutsu"]]);

const costOf = p => ECONOMY_KEY[p.economy] ?? "other";

/**
 * Groups, cost rows and hotbar slots from a combatVM-shaped object.
 * @param {{basic: {sections: object[]}, jutsu: object[]}} combat
 * @param {(id: string) => string} [categoryOf]   a feature pill's item category
 */
export function hudGroups(combat, categoryOf = () => "feat") {
  const bins = new Map(TAB_ORDER.map(([key, label]) => [key, { key, label, pills: [] }]));
  for ( const s of combat?.basic?.sections ?? [] ) {
    if ( s.key === "features" ) for ( const p of s.pills ?? [] ) bins.get(featureTab(categoryOf(p.id))).pills.push(p);
    else if ( s.skill || String(s.key).startsWith("skills") ) bins.get("skills").pills.push(...(s.pills ?? []));
    else if ( bins.has(s.key) ) bins.get(s.key).pills.push(...(s.pills ?? []));
  }
  for ( const g of combat?.jutsu ?? [] ) {
    const bin = bins.get(g.key);
    if ( !bin ) continue;
    bin.pills.push(...(g.rows ?? []).flatMap(r => r.pills ?? []));
    bin.sub = g.sub ?? "";
    bin.jutsu = true;
  }
  const groups = [...bins.values()].filter(g => g.pills.length);
  const byCost = COST_ROWS.map(([key, label]) => ({ key, label,
    pills: groups.filter(g => g.key !== "core").flatMap(g => g.pills).filter(p => costOf(p) === key) })).filter(r => r.pills.length);
  const order = ["strikes", ...groups.filter(g => g.jutsu).map(g => g.key), "class", "clan", "feats", "items", "skills", "core"];
  const slots = order.flatMap(k => groups.find(g => g.key === k)?.pills ?? []);
  return { groups, byCost, slots };
}

/** Split slots into hotbar pages of 10, numbered 1–9, 0. */
export function hotbarPages(slots, size = 10) {
  const pages = [];
  for ( let i = 0; i < slots.length; i += size ) pages.push(slots.slice(i, i + size).map((p, n) => ({ ...p, slotKey: String((n + 1) % 10) })));
  return pages.length ? pages : [[]];
}

const DISC_LETTER = { nin: "N", gen: "G", tai: "T", buki: "B" };
const ECONOMY_TAG = { bonus: "Bonus", reaction: "Reaction" };

/** A hotbar tile's short tag: discipline letter, rank, then cost (or uses, or the strike's damage). */
export function slotTag(pill, item = null) {
  const disc = DISC_LETTER[item?.system?.discipline] ?? "";
  const tail = pill.cost || pill.sub || ECONOMY_TAG[pill.economy] || (item?.type === "weapon" ? "Strike" : "");
  return [disc, pill.rank ?? "", tail].filter(Boolean).join(" · ");
}

const pips = (value, max) => Array.from({ length: max }, (_, i) => ({ on: i < value }));

/**
 * Everything the HUD prints for one character.
 * @param {Actor} actor
 * @param {{layout?: string, tab?: string, cost?: string, page?: number, more?: boolean, combat?: object}} [state]
 *   tab: "all" or a group key; cost: "all" or action|bonus|reaction|other.
 */
export function hudVM(actor, { layout = "radial", tab = "all", cost = "all", page = 0, combat = null } = {}) {
  const c = combat ?? combatVM(actor);
  const r = railVM(actor);
  const { groups, byCost, slots } = hudGroups(c, id => actor.items?.get?.(id)?.system?.category ?? "feat");
  // King 2026-12-29: the scroll fan shows one deck at a time (no "All"); the first deck opens by default.
  const decks = layout === "fan";
  const activeGroup = groups.find(g => g.key === tab) ?? (decks ? groups[0] ?? null : null);
  const tabKey = activeGroup ? activeGroup.key : "all";
  const inTab = activeGroup ? activeGroup.pills : slots;
  const costKey = COST_ROWS.some(([k]) => k === cost) ? cost : "all";
  const shown = costKey === "all" ? inTab : inTab.filter(p => costOf(p) === costKey);
  const pages = hotbarPages(shown);
  const pageIndex = Math.min(Math.max(0, page), pages.length - 1);
  const wof = Math.max(0, Math.min(3, Number(actor.system?.willOfFire?.value) || 0));
  const design = designOf(actor);
  const layoutKey = HUD_LAYOUTS[layout] ? layout : "radial";
  const ring = ringPositions(groups.length);
  const spread = fanSpread(shown.length);
  const amps = (c.amps?.rows ?? []).map(a => {
    const effect = actor.effects?.get?.(a.id);
    const rounds = roundsLeft(effect?.duration);
    // EFF2: a hidden Amp is "Unknown effect" to players.
    if ( effect?.flags?.n5e?.hidden && !globalThis.game?.user?.isGM ) return { id: a.id, name: "Unknown effect", rounds: rounds == null ? "" : `${rounds} rd`, tip: "" };
    return { id: a.id, name: a.name ?? a.label ?? "Amp", rounds: rounds == null ? "" : `${rounds} rd`, tip: a.tip ?? "" };
  });
  return {
    layout: layoutKey, is: { [layoutKey]: true },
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
    amps: { rows: amps, limit: c.amps?.limit ?? "" },
    economy: c.economy ?? [],
    // Every layout: the same tabs (All plus each non-empty group) and the four action types.
    tabs: [...(decks ? [] : [{ key: "all", label: "All", count: slots.length, active: tabKey === "all" }]),
      ...groups.map(g => ({ key: g.key, label: g.label, count: g.pills.length, active: g.key === tabKey }))],
    costs: [{ key: "all", label: "All types", active: costKey === "all", count: inTab.length },
      ...COST_ROWS.map(([key, label]) => ({ key, label, count: inTab.filter(p => costOf(p) === key).length, active: key === costKey }))],
    activeTab: { key: tabKey, label: activeGroup?.label ?? "All", sub: activeGroup?.sub ?? "", pills: shown },
    pills: shown,
    groups,
    // King 2026-12-29: the radial list's symbol key.
    legend: [["action", "Action"], ["bonus", "Bonus action"], ["reaction", "Reaction"], ["fullTurn", "Full turn"], ["free", "Free & special"], ["minute", "Minutes or longer"]]
      .map(([type, label]) => ({ label, svg: glyph({ type })?.svg ?? "" })),
    byCost: COST_ROWS.map(([key, label]) => ({ key, label, pills: inTab.filter(p => costOf(p) === key) })).filter(x => x.pills.length),
    allByCost: byCost,
    pages: pages.map((p, i) => ({ index: i, label: String(i + 1), active: i === pageIndex })),
    // King 2026-12-24: the hotbar's tiles (mockup D): key, name and a short tag (discipline · rank · cost).
    slots: pages[pageIndex].map(p => ({ ...p, tag: slotTag(p, actor.items?.get?.(p.id)) })), multiPage: pages.length > 1,
    radial: groups.map((g, i) => ({ key: g.key, label: g.label, count: g.pills.length, active: g.key === tabKey, ...ring[i] })),
    fan: { cards: decks ? shown.map((p, i) => ({ ...p, ...spread[i], text: fanText(actor, p) })) : [] },
    empty: !groups.length
  };
}
