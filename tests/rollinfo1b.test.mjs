import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { inspectD20, inspectDamage, modifierRow } from "../module/rules/roll-inspector.mjs";
import { inspectButton, addInspectButton } from "../module/applications/roll-inspector.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const read = p => fs.readFileSync(path.join(ROOT, p), "utf8");

const parts = [
  { label: "Dexterity", value: 3 },
  { label: "Bless (1d4)", value: 0, dice: "1d4", rolled: 3 },
  { label: "Cover", value: -2, removed: true },
  { label: "Lucky", value: 1, added: true },
  { label: "Weakened", value: -1, was: -2, adjustedBy: "Resolve" }
];

test("ROLLINFO1b: modifier rows say what each did", () => {
  assert.deepEqual(modifierRow(parts[1]), { label: "Bless (1d4)", value: "1d4 (rolled 3)", status: "", removed: false });
  assert.equal(modifierRow(parts[2]).status, "Unticked in the roll dialog");
  assert.equal(modifierRow(parts[3]).status, "Added by the roller");
  assert.equal(modifierRow(parts[4]).status, "Changed from −2 by Resolve");
  assert.equal(modifierRow(parts[2], { edits: false }), null, "roll edits hidden from this viewer");
});

test("ROLLINFO1b: a save against a DC: dice, modifiers, margin, four-tier thresholds, decisive", () => {
  const vm = inspectD20({ label: "Wisdom save", kind: "save", mode: "advantage", natural: 11, threshold: 19, total: 17, bonus: 6, dc: 15,
    fourTier: true, degree: 2, breakdown: { parts } }, { faces: [{ value: 4, kept: false }, { value: 12, kept: true }], after: [{ label: "Bonus after the roll", total: 20 }] });
  assert.equal(vm.dice.mode, "Advantage (higher d20)");
  assert.deepEqual(vm.dice.faces, [{ value: 4, kept: false }, { value: 12, kept: true }]);
  assert.equal(vm.dice.critRange, "19–20");
  assert.equal(vm.modifiers.length, 5);
  assert.equal(vm.bonus, "+6");
  const [dc] = vm.against;
  assert.equal(dc.label, "DC 15");
  assert.equal(dc.outcome, "Success");
  assert.equal(dc.margin, "+2");
  assert.deepEqual(dc.tiers, ["Critical Failure: 10 or less", "Failure: 11 to 14", "Success: 15 to 19", "Critical Success: 20 or more"]);
  assert.deepEqual(dc.decisive, ["Dexterity", "Bless (1d4)"], "without either it would be 14, a Failure");
  assert.deepEqual(vm.after, [{ label: "Bonus after the roll", total: 20 }]);
});

test("ROLLINFO1b: what's hidden stays hidden", () => {
  const roll = { label: "Attack", kind: "attack", natural: 10, total: 15, bonus: 5, breakdown: { parts }, targets: [{ name: "Bandit", ac: 14 }] };
  const shown = inspectD20(roll);
  assert.equal(shown.against[0].outcome, "Hit");
  assert.equal(shown.against[0].label, "Bandit: AC 14");
  const hidden = inspectD20(roll, { view: { breakdown: false, ac: false } });
  assert.equal(hidden.modifiers, null);
  assert.equal(hidden.bonus, null);
  assert.deepEqual(hidden.against, []);
  assert.deepEqual(inspectD20({ ...roll, kind: "check", dc: 12, targets: [] }, { view: { dc: false } }).against, []);
});

test("ROLLINFO1b: damage: parts with their dice, then each creature's steps", () => {
  const vm = inspectDamage({ crit: true, total: 14, rollTrace: { parts: [{ type: "fire", amount: 14, formula: "4d6", normalFormula: "2d6",
    dice: [{ formula: "4d6", results: [{ value: 3, kept: true }, { value: 4, kept: true }, { value: 2, kept: true }, { value: 5, kept: true }] }] }] } },
  [{ actorName: "Bandit", mode: "full", rolled: 14, damageInput: 14, finalDamage: 9, hpDamage: 9, cpDamage: 0,
    steps: ["DR 5 per pool: −5"], reaction: "Deflection", rolledReduction: 0, reactionMultiplier: 1 }]);
  assert.equal(vm.title, "Critical damage");
  assert.equal(vm.parts[0].normalFormula, "2d6");
  assert.equal(vm.parts[0].dice[0].results.length, 4);
  assert.equal(vm.applied[0].final, 9);
  assert.deepEqual(vm.applied[0].steps, ["DR 5 per pool: −5"]);
  assert.equal(vm.applied[0].reaction, "Deflection");
  assert.equal(inspectDamage({ instances: [{ amount: 6, type: "cold" }] }).total, 6, "no roll trace: the stored parts");
});

test("ROLLINFO1b: the magnifier on roll and damage cards, and on action card rows", () => {
  assert.match(inspectButton("a,b"), /data-n5e-inspect="a,b"/);
  assert.match(inspectButton("a"), /aria-label="Inspect this roll"/);
  const inserted = [];
  const header = { insertAdjacentHTML: (_, h) => inserted.push(h) };
  const html = { querySelector: sel => (sel === "[data-n5e-inspect]" ? null : header) };
  addInspectButton({ id: "m1", flags: { n5e: { roll: {} } } }, html);
  addInspectButton({ id: "m2", flags: { n5e: {} } }, html);
  assert.equal(inserted.length, 1);
  assert.match(inserted[0], /data-n5e-inspect="m1"/);
  assert.match(read("module/workflow/action-card.mjs"), /inspectButton\(inspectIds/);
  assert.match(read("templates/apps/roll-inspector.hbs"), /Decided by/);
  assert.match(read("n5e.mjs"), /registerRollInspector\(\)/);
});
