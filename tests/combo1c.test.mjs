import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeActor, baseAbilities } from "./helpers/actor.mjs";
import { effectsPanelVM, rowKind } from "../module/rules/effects-panel.mjs";
import { hudVM } from "../module/view-models/token-hud.mjs";
import N5E from "../module/config/index.mjs";

globalThis.CONFIG ??= {};
CONFIG.N5E ??= N5E;
const ROOT = path.join(import.meta.dirname, "..");

const fx = (over) => ({ id: over.id ?? Math.random().toString(36).slice(2), name: over.name ?? "E", img: "", disabled: false,
  statuses: new Set(over.statuses ?? []), system: over.system ?? {}, duration: over.duration ?? {}, ...over, });

test("COMBO1c EFFP1: rows sorted into Amps, Conditions, States and Other effects", () => {
  const actor = { name: "Himari", img: "", effects: [
    fx({ id: "a1", type: "amp", name: "Blade Heart", system: {}, duration: { type: "turns", remaining: 3 } }),
    fx({ id: "a2", type: "amp", name: "Ember", system: { outsideLimits: true } }),
    fx({ id: "c1", type: "condition", name: "Bruised", system: { key: "bruised", ranks: 2 } }),
    fx({ id: "s1", type: "base", name: "Prone", statuses: ["prone"] }),
    fx({ id: "o1", type: "base", name: "Haste", origin: "Item.x" }),
    fx({ id: "off", type: "base", name: "Off", disabled: true })
  ] };
  assert.equal(rowKind(actor.effects[3]), "state");
  const vm = effectsPanelVM(actor, { conditions: { bruised: { label: "Bruised", maxRanks: 3 } }, ampLimit: "ruleOfThree",
    sourceName: () => "Kunai", conditionText: (k, r) => `${k} ${r}` });
  assert.deepEqual(vm.sections.map(s => s.key), ["amp", "condition", "state", "effect"]);
  const amps = vm.sections[0];
  assert.equal(amps.note, "Rule of 3's: 1 of 3", "an Amp outside the limits doesn't count");
  assert.equal(amps.rows.find(r => r.id === "a1").rounds, "3 rd");
  const bruised = vm.sections[1].rows[0];
  assert.equal(bruised.ranks, 2);
  assert.equal(bruised.ranked, true);
  assert.equal(bruised.canAdd, true);
  assert.equal(bruised.tip, "bruised 2");
  assert.equal(vm.sections[3].rows[0].source, "Kunai");
  assert.ok(!vm.sections.flatMap(s => s.rows).some(r => r.id === "off"), "disabled effects are left out");
  assert.equal(effectsPanelVM({ name: "X", effects: [] }).empty, true);
});

test("COMBO1c EFFP1: over the Rule of 3's is flagged; a condition at max can't go higher", () => {
  const amps = [1, 2, 3, 4].map(i => fx({ id: `a${i}`, type: "amp", name: `Amp ${i}` }));
  const vm = effectsPanelVM({ name: "X", effects: [...amps, fx({ id: "c", type: "condition", system: { key: "bruised", ranks: 3 } })] },
    { conditions: { bruised: { label: "Bruised", maxRanks: 3 } }, ampLimit: "ruleOfThree" });
  assert.equal(vm.sections[0].over, true);
  assert.equal(vm.sections[1].rows[0].canAdd, false);
});

test("COMBO1c: the action HUD works for NPCs", () => {
  const npc = makeActor({ type: "npc", name: "Rogue Ninja", system: { ...baseAbilities } });
  const vm = hudVM(npc, { layout: "hotbar" });
  assert.equal(vm.name, "Rogue Ninja");
  assert.ok(Array.isArray(vm.tabs));
  const src = fs.readFileSync(path.join(ROOT, "module/applications/token-hud.mjs"), "utf8");
  assert.match(src, /\["character", "npc"\]\.includes\(actor\.type\)/);
});

test("COMBO1c: panel template, buttons and registration are wired", () => {
  const read = p => fs.readFileSync(path.join(ROOT, p), "utf8");
  assert.match(read("templates/apps/effects-panel.hbs"), /data-action="effRemove"/);
  assert.match(read("templates/hud/token-hud.hbs"), /data-action="hudEffects"/);
  assert.match(read("module/applications/token-hud.mjs"), /addEffectsPanelButton/);
  assert.match(read("n5e.mjs"), /registerEffectsPanel/);
  assert.match(read("module/settings.mjs"), /effectsPanelPosition/);
});
