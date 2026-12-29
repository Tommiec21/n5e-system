import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Handlebars from "handlebars";
import { makeActor, load, baseAbilities, taiSpec } from "./helpers/actor.mjs";
import { hudVM, hudGroups, hotbarPages, themeClasses, HUD_LAYOUTS, COST_ROWS, roundsLeft, ringPositions, fanSpread, featureTab, slotTag } from "../module/view-models/token-hud.mjs";
import { registerHelpers } from "../module/applications/helpers.mjs";
import N5E from "../module/config/index.mjs";

globalThis.CONFIG ??= {};
CONFIG.N5E ??= N5E;
const ROOT = path.join(import.meta.dirname, "..");

const jutsu = (id, name, discipline, rank, activation = "action") => ({ _id: id, name, type: "jutsu",
  system: { discipline, rank, keywords: [], cost: { mode: "chakra", value: 3 }, activation: { type: activation } } });

const make = () => {
  const kunai = load("equipment", "Kunai");
  kunai.system.equipped = true;
  return makeActor({ name: "Himari", system: { ...baseAbilities }, items: [taiSpec(3), kunai,
    jutsu("nin0000000000001", "Zephyr Strike", "nin", "D"), jutsu("gen0000000000001", "Hiding in Shadow", "gen", "D", "bonus"),
    jutsu("tai0000000000001", "Dempsey Roll", "tai", "C", "reaction")] });
};

test("HUD1: groups follow the Combat tab; cost rows and hotbar slots", () => {
  const combat = { basic: { sections: [{ key: "core", label: "Actions", pills: [{ name: "Dodge", economy: "action" }] },
    { key: "strikes", label: "Strikes", pills: [{ name: "Katana", economy: "action" }] }] },
    jutsu: [{ key: "nin", label: "Ninjutsu", rows: [{ pills: [{ name: "Zephyr", economy: "action" }, { name: "Barrier", economy: "reaction" }] }] },
      { key: "gen", label: "Genjutsu", rows: [] }] };
  const { groups, byCost, slots } = hudGroups(combat);
  assert.deepEqual(groups.map(g => g.key), ["core", "strikes", "nin"], "empty disciplines are dropped");
  assert.deepEqual(byCost.map(r => r.key), ["action", "reaction"], "core actions stay out of the cost view");
  assert.deepEqual(byCost[0].pills.map(p => p.name), ["Katana", "Zephyr"]);
  assert.deepEqual(slots.map(p => p.name), ["Katana", "Zephyr", "Barrier", "Dodge"], "strikes, jutsu, then core");
  assert.deepEqual(COST_ROWS.map(r => r[0]), ["action", "bonus", "reaction", "other"]);
});

test("HUD1: hotbar pages of ten, keys 1–9 then 0", () => {
  const pages = hotbarPages(Array.from({ length: 12 }, (_, i) => ({ name: `p${i}` })));
  assert.equal(pages.length, 2);
  assert.deepEqual(pages[0].map(p => p.slotKey), ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]);
  assert.deepEqual(pages[1].map(p => p.slotKey), ["1", "2"]);
  assert.deepEqual(hotbarPages([]), [[]]);
});

test("HUD1: the theme is the sheet design's own scope", () => {
  assert.deepEqual(themeClasses("default"), ["n5e-v2"]);
  assert.deepEqual(themeClasses("glass"), ["n5e-v2", "n5e-design-glass", "n5e-design"]);
  assert.deepEqual(Object.keys(HUD_LAYOUTS), ["bar", "radial", "hotbar", "fan", "strip"]);
});

test("HUD1: hudVM for a character, and every layout renders", () => {
  const actor = make();
  const vm = hudVM(actor, { layout: "bar" });
  assert.equal(vm.layout, "bar");
  assert.ok(vm.is.bar);
  assert.equal(hudVM(actor, { layout: "dock" }).layout, "radial", "a saved side dock choice falls back to radial");
  assert.equal(vm.name, "Himari");
  assert.ok(vm.groups.some(g => g.key === "strikes"));
  assert.ok(vm.groups.some(g => g.key === "nin" && g.jutsu));
  assert.equal(vm.activeTab.key, "all", "All opens first");
  assert.deepEqual(vm.byCost.map(r => r.key).filter(k => k !== "other"), ["action", "bonus", "reaction"]);
  assert.equal(hudVM(actor, { layout: "nope" }).layout, "radial", "King 2026-12-24: radial is the default");
  const hbs = Handlebars.create();
  registerHelpers(hbs);
  hbs.registerPartial("systems/n5e/templates/parts/action-pill.hbs", fs.readFileSync(path.join(ROOT, "templates/parts/action-pill.hbs"), "utf8"));
  const tpl = hbs.compile(fs.readFileSync(path.join(ROOT, "templates/hud/token-hud.hbs"), "utf8"));
  for ( const layout of Object.keys(HUD_LAYOUTS) ) {
    const html = tpl({ ...hudVM(actor, { layout, more: true }), editable: false, canEndTurn: true });
    assert.match(html, new RegExp(`layout-${layout}`));
    assert.match(html, /data-action="hudClose"/);
    assert.match(html, /data-action="toggleEconomy"|Will of Fire/);
    assert.match(html, /Zephyr Strike|data-action="hudMore"|data-group="nin"|data-tab="action"/, `${layout} offers the jutsu`);
    assert.match(html, /class="hud-band"|class="hud-strip-id"|class="hud-hb-top"/, `${layout} has its header`);
    assert.match(html, /data-action="hudEndTurn"/, `${layout} has End turn`);
    assert.match(html, /data-action="hudTab"/, `${layout} has the tabs`);
    assert.doesNotMatch(html, /toggleConcentration/, "the HUD has no edit controls");
    // King 2026-12-29: group tabs aren't Foundry ".tab[data-tab]" elements (Foundry hides the inactive ones).
    assert.doesNotMatch(html, /class="tab /, `${layout} tabs avoid Foundry's tab class`);
  }
  // King 2026-12-29 radial: a symbol key beside the group title.
  const radial = tpl({ ...hudVM(actor, { layout: "radial" }), editable: false });
  assert.match(radial, /hud-legend[\s\S]*Bonus action[\s\S]*Reaction[\s\S]*Jutsu rank/);
  // King 2026-12-29 smart hotbar: HP and Chakra together; action types before the groups.
  const hot = tpl({ ...hudVM(actor, { layout: "hotbar" }), editable: false });
  assert.match(hot, /hud-hb-vitals[\s\S]*HP [\s\S]*Chakra [\s\S]*hud-economy/);
  assert.ok(hot.indexOf('data-action="hudCost"') < hot.indexOf('data-action="hudTab"'));
  // King 2026-12-29 scroll fan: decks without "All", turn buttons with the filters, a symbol key, stats first.
  const fanVM = hudVM(actor, { layout: "fan" });
  assert.ok(!fanVM.tabs.some(x => x.key === "all"));
  assert.equal(fanVM.activeTab.key, fanVM.groups[0].key);
  const fanHtml = tpl({ ...fanVM, editable: false });
  assert.match(fanHtml, /hud-fan-vitals[\s\S]*hud-fan-filters[\s\S]*hud-economy[\s\S]*hud-legend[\s\S]*class="hud-fan"/);
  // King 2026-12-29 command bar: every group tab, no level, buttons on the action panel, chips under the stats.
  const bar = tpl({ ...hudVM(actor, { layout: "bar" }), editable: false, canEndTurn: true });
  assert.match(bar, /class="hud-tab nin[^"]*"[^>]*data-group="nin"/);
  assert.doesNotMatch(bar, /Level \d/);
  const left = bar.slice(bar.indexOf("hud-left"), bar.indexOf("hud-mid"));
  const mid = bar.slice(bar.indexOf("hud-mid"), bar.indexOf("hud-right"));
  assert.match(left, /class="hud-status"/);
  assert.doesNotMatch(left, /data-action="hudQuickRef"/);
  assert.match(mid, /data-action="hudQuickRef"[\s\S]*data-action="hudClose"/);
  assert.doesNotMatch(mid, /class="hud-status"/);
});

test("HUD1: settings, registration, styles", () => {
  const settings = fs.readFileSync(path.join(ROOT, "module/settings.mjs"), "utf8");
  assert.match(settings, /"tokenHudLayout", \{[^}]*scope: "client"/);
  assert.match(settings, /"tokenHudLayout", \{[^}]*default: "radial"/);
  assert.match(settings, /"tokenHudInCombat", \{[^}]*type: Boolean, default: true/);
  assert.match(fs.readFileSync(path.join(ROOT, "n5e.mjs"), "utf8"), /token-hud\.mjs"\)\.then\(m => m\.registerTokenHud\(\)\)/);
  assert.ok(JSON.parse(fs.readFileSync(path.join(ROOT, "system.json"), "utf8")).styles.includes("styles/token-hud.css"));
  const app = fs.readFileSync(path.join(ROOT, "module/applications/token-hud.mjs"), "utf8");
  assert.match(app, /Hooks\.on\("renderTokenHUD", addTokenHudButton\)/);
  assert.match(app, /combat\?\.started/);
});

test("HUD1b: Amp time in rounds, ring and fan geometry", () => {
  assert.equal(roundsLeft({ type: "seconds", remaining: 60 }), 10, "1 round = 6 seconds");
  assert.equal(roundsLeft({ type: "seconds", remaining: 3600 }), 600);
  assert.equal(roundsLeft({ type: "seconds", remaining: 7 }), 2, "rounded up");
  assert.equal(roundsLeft({ type: "turns", remaining: 2.5 }), 3);
  assert.equal(roundsLeft({ type: "none" }), null);
  assert.equal(roundsLeft(undefined), null);
  assert.deepEqual(ringPositions(4, 100), [{ x: 0, y: -100 }, { x: 100, y: 0 }, { x: 0, y: 100 }, { x: -100, y: 0 }]);
  const fan = fanSpread(5);
  assert.deepEqual(fan.map(f => f.rot), [-10, -5, 0, 5, 10]);
  assert.equal(fan[2].drop, 0);
  assert.ok(fan[0].drop > fan[1].drop);
  assert.deepEqual(fanSpread(1), [{ rot: 0, drop: 0 }]);
});

test("HUD1b: one chip per Amp; hotbar pills keep the sheet size; Dossier formatting", () => {
  const tpl = fs.readFileSync(path.join(ROOT, "templates/hud/token-hud.hbs"), "utf8");
  assert.match(tpl, /\{\{#each amps\.rows\}\}<span class="chip amp"/);
  assert.doesNotMatch(tpl, /Amps: \{\{#each/);
  const css = fs.readFileSync(path.join(ROOT, "styles/token-hud.css"), "utf8");
  assert.doesNotMatch(css, /hud-slot \.act-pill \{[^}]*width: 100%/);
  for ( const piece of ["hud-band", "hud-stats", "hud-brush", "branches.svg", "brush.svg"] ) assert.ok(css.includes(piece), piece);
});

test("HUD1c: class and clan resource pools in the vitals", () => {
  const actor = make();
  actor.system.resources = { chakraSurge: { label: "Chakra Surge", value: 2, maxValue: 3, recovery: [{ on: "lr" }], sort: 0 }, empty: { label: "None", value: 0, maxValue: 0 } };
  const vm = hudVM(actor, { layout: "bar" });
  assert.deepEqual(vm.pools.map(p => [p.label, p.value, p.max]), [["Chakra Surge", 2, 3]], "pools with a maximum only; Will of Fire and feature uses stay out");
  assert.ok(!hudVM(make(), { layout: "bar" }).pools.length, "none when the character has none");
  const tpl = fs.readFileSync(path.join(ROOT, "templates/hud/token-hud.hbs"), "utf8");
  assert.match(tpl, /\{\{> stats\}\}\{\{> pools\}\}/);
});

test("HUD1c: Class, Clan and Feats tabs by feature category; Skills in one tab; every action type offered", () => {
  assert.equal(featureTab("classFeature"), "class");
  assert.equal(featureTab("classFeatureOption"), "class");
  assert.equal(featureTab("clanFeature"), "clan");
  assert.equal(featureTab("clanFeatureOption"), "clan");
  assert.equal(featureTab("feat"), "feats");
  const cats = { a: "classFeature", b: "clanFeature", c: "feat" };
  const combat = { basic: { sections: [
    { key: "features", label: "Features", pills: [{ id: "a", name: "Chakra Surge", economy: "bonus" }, { id: "b", name: "Byakugan", economy: "action" }, { id: "c", name: "Alert", economy: "reaction" }] },
    { key: "skills-action", label: "Skill Action", skill: true, pills: [{ name: "Grapple", economy: "action" }] },
    { key: "skills-bonus", label: "Skill Bonus", skill: true, pills: [{ name: "Hide", economy: "bonus" }] }] },
    jutsu: [{ key: "tai", label: "Taijutsu", rows: [{ pills: [{ name: "Leaf Gale", economy: "action" }] }] }] };
  const { groups } = hudGroups(combat, id => cats[id]);
  assert.deepEqual(groups.map(g => [g.key, g.pills.map(p => p.name)]), [["class", ["Chakra Surge"]], ["clan", ["Byakugan"]], ["feats", ["Alert"]],
    ["skills", ["Grapple", "Hide"]], ["tai", ["Leaf Gale"]]]);
  const actor = make();
  const vm = hudVM(actor, { tab: "nin", cost: "bonus" });
  assert.deepEqual(vm.costs.map(c => c.key), ["all", "action", "bonus", "reaction", "other"], "all four action types are always offered");
  assert.equal(vm.activeTab.key, "nin");
  assert.ok(vm.pills.every(p => p.economy === "bonus"));
  assert.equal(vm.tabs[0].key, "all");
});

test("HUD1: the action-type buttons don't restyle the pills' cost", () => {
  const css = fs.readFileSync(path.join(ROOT, "styles/token-hud.css"), "utf8");
  assert.doesNotMatch(css, /\.n5e-token-hud \.cost[ .:{]/, "no HUD rule on .cost outside the fan cards");
  assert.match(css, /\.n5e-token-hud \.act-pill \{ font-size: 13px; line-height: 1\.2; \}/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "templates/hud/token-hud.hbs"), "utf8"), /class="cost /);
});

test("HUD1: the Smart hotbar follows mockup D (ten tiles with key, name and tag)", () => {
  assert.equal(slotTag({ rank: "D", cost: "4 CP" }, { system: { discipline: "nin" } }), "N · D · 4 CP");
  assert.equal(slotTag({ sub: "1d4 +5" }, { type: "weapon", system: {} }), "1d4 +5");
  assert.equal(slotTag({ economy: "reaction" }, null), "Reaction");
  assert.equal(slotTag({ name: "Dodge" }, null), "");
  const vm = hudVM(make(), { layout: "hotbar" });
  assert.ok(vm.slots.length <= 10 && vm.slots.every(s => "tag" in s && s.slotKey));
  const tpl = fs.readFileSync(path.join(ROOT, "templates/hud/token-hud.hbs"), "utf8");
  assert.match(tpl, /class="hud-tile /);
  const css = fs.readFileSync(path.join(ROOT, "styles/token-hud.css"), "utf8");
  assert.match(css, /\.hud-hb-slots \{ display: grid; grid-template-columns: repeat\(10, minmax\(0, 1fr\)\)/);
});
