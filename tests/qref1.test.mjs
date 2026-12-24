import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Handlebars from "handlebars";
import { makeActor, load, baseAbilities, taiSpec } from "./helpers/actor.mjs";
import { plainText, firstSentence, activityParts, quickSummary } from "../module/rules/quick-summary.mjs";
import { quickRefVM, QREF_TABS } from "../module/view-models/quick-ref.mjs";
import { registerHelpers } from "../module/applications/helpers.mjs";
import N5E from "../module/config/index.mjs";

globalThis.CONFIG ??= {};
CONFIG.N5E ??= N5E;
const ROOT = path.join(import.meta.dirname, "..");
const labels = { lacerated: "Lacerated", weakened: "Weakened", corroded: "Corroded" };
const labelOf = k => labels[k] ?? k;

test("QREF1: plain text and first sentence", () => {
  assert.equal(plainText("<p>Deal <b>2d6</b> fire.</p><p>Then&nbsp;more.</p>"), "Deal 2d6 fire. Then more.");
  assert.equal(plainText("Gain @Condition[burned]{Burned}."), "Gain Burned.");
  assert.equal(firstSentence("<p>You strike fast. Then you rest.</p>"), "You strike fast.");
  assert.equal(firstSentence(""), "");
  assert.ok(firstSentence(`<p>${"a".repeat(300)}</p>`).length <= 140);
});

test("QREF1: King's example, from automation (Chakra Scalpel)", () => {
  const scalpel = { type: "save", damage: { parts: [{ formula: "5d4+10", type: "slashing" }] }, save: { abilities: ["con"], onSuccess: "none" },
    inflicts: [{ key: "lacerated", ranks: 1 }, { key: "weakened", ranks: 1 }] };
  assert.deepEqual(activityParts(scalpel, labelOf), ["5d4+10 slashing", "CON save or Lacerated, Weakened"]);
  assert.equal(quickSummary({ system: {} }, [scalpel], labelOf).text, "5d4+10 slashing · CON save or Lacerated, Weakened");
  assert.deepEqual(activityParts({ type: "attack", attack: { count: 2 }, damage: { parts: [{ formula: "1d8", type: "piercing" }] } }), ["2 attacks", "1d8 piercing"]);
  assert.deepEqual(activityParts({ type: "save", save: { abilities: ["dex"], onSuccess: "half" }, damage: { parts: [{ formula: "8d6", type: "fire" }] } }), ["8d6 fire", "DEX save for half"]);
  assert.deepEqual(activityParts({ type: "heal", heal: { formula: "2d8", pool: "hp" } }), ["Restore 2d8 HP"]);
  assert.deepEqual(activityParts({ type: "utility", condition: { key: "corroded", ranks: 2 } }, labelOf), ["Corroded 2"]);
  assert.deepEqual(activityParts({ type: "utility", movement: { kind: "push", distance: 10 } }), ["Push 10 ft"]);
});

test("QREF1: a written Quick summary always wins; else the description's first sentence", () => {
  assert.deepEqual(quickSummary({ system: { quickSummary: "Reroll 1s and 2s for poison damage" } }, [{ type: "attack" }]),
    { text: "Reroll 1s and 2s for poison damage", written: true });
  assert.deepEqual(quickSummary({ system: { quickSummary: "  ", description: "<p>You gain resistance. More text.</p>" } }, []),
    { text: "You gain resistance.", written: false });
});

const feat = (id, name, category, extra = {}) => ({ _id: id, name, type: "feat", system: { category, description: `<p>${name} does a thing.</p>`, ...extra } });
const jutsu = (id, name, discipline, rank) => ({ _id: id, name, type: "jutsu",
  system: { discipline, rank, keywords: [], cost: { mode: "chakra", value: 4 }, activation: { type: "action" }, description: `<p>${name}.</p>` } });

test("QREF1: rows under Class, Clan, Feats, jutsu disciplines and Strikes", () => {
  const kunai = load("equipment", "Kunai");
  kunai.system.equipped = true;
  const actor = makeActor({ name: "Rin", system: { ...baseAbilities }, items: [taiSpec(3), kunai,
    feat("cls0000000000001", "Chakra Scalpel", "classFeature", { activation: { type: "action" }, quickSummary: "5d4+10, CON save or Lacerated and Weakened" }),
    feat("cln0000000000001", "Tainted Hands", "clanFeature", { featureType: "passive" }),
    feat("fet0000000000001", "Alert", "feat"),
    jutsu("nin0000000000002", "Zeta", "nin", "C"), jutsu("nin0000000000001", "Alpha", "nin", "D")] });
  assert.deepEqual(QREF_TABS.map(t => t[0]), ["strikes", "class", "clan", "feats", "nin", "gen", "tai", "buki", "items"]);
  const vm = quickRefVM(actor);
  const keys = vm.sections.map(s => s.key);
  for ( const k of ["strikes", "class", "clan", "feats", "nin"] ) assert.ok(keys.includes(k), k);
  const cls = vm.sections.find(s => s.key === "class").rows.find(r => r.name === "Chakra Scalpel");
  assert.equal(cls.summary, "5d4+10, CON save or Lacerated and Weakened");
  assert.ok(cls.written && cls.usable);
  const clan = vm.sections.find(s => s.key === "clan").rows[0];
  assert.equal(clan.meta, "Passive");
  assert.equal(clan.usable, false);
  assert.deepEqual(vm.sections.find(s => s.key === "nin").rows.map(r => r.name), ["Alpha", "Zeta"], "by rank, then name");
  assert.match(vm.sections.find(s => s.key === "nin").rows[0].meta, /D-Rank · Action · 4 CP/);
  assert.ok(vm.sections.find(s => s.key === "strikes").rows.length >= 1);
  const only = quickRefVM(actor, { tab: "clan" });
  assert.deepEqual(only.sections.map(s => s.key), ["clan"]);
  assert.equal(only.tabs[0].key, "all");
  const hbs = Handlebars.create();
  registerHelpers(hbs);
  const html = hbs.compile(fs.readFileSync(path.join(ROOT, "templates/hud/quick-ref.hbs"), "utf8"))({ ...vm, editable: true });
  assert.match(html, /Chakra Scalpel/);
  assert.match(html, /data-action="useItem"/);
  assert.match(html, /qr-summary written/);
});

test("QREF1: the field, the item sheet input, and both buttons", () => {
  const actor = makeActor({ name: "X", system: { ...baseAbilities }, items: [feat("fet0000000000002", "Alert", "feat")] });
  assert.equal([...actor.items][0].system.quickSummary, "");
  assert.match(fs.readFileSync(path.join(ROOT, "templates/item/description.hbs"), "utf8"), /name="system\.quickSummary"/);
  assert.match(fs.readFileSync(path.join(ROOT, "templates/hud/token-hud.hbs"), "utf8"), /data-action="hudQuickRef"/);
  assert.match(fs.readFileSync(path.join(ROOT, "templates/actor/designs/shared/header-buttons.hbs"), "utf8"), /data-action="quickRef"/);
  assert.match(fs.readFileSync(path.join(ROOT, "templates/actor/character/header.hbs"), "utf8"), /data-action="quickRef"/);
  assert.match(fs.readFileSync(path.join(ROOT, "module/applications/actor/character-sheet.mjs"), "utf8"), /quickRef: CharacterSheet\.#onQuickRef/);
});
