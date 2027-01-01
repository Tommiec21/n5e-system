import test from "node:test";
import assert from "node:assert/strict";
import { decide, choicesFor } from "../module/rules/adversary-ai/decide.mjs";
import { normalizeProfile } from "../module/rules/adversary-ai/profile.mjs";
import { averageFormula } from "../module/rules/adversary-ai/dice.mjs";
import { optionFrom } from "../module/rules/adversary-ai/options.mjs";
import { gap } from "../module/rules/adversary-ai/score.mjs";

const unit = (id, side, x, over = {}) => ({ id, name: id, side, x, y: 0, size: 1, speed: 30, hp: { value: 40, max: 40 },
  ac: 14, saves: {}, role: "none", ...over });
const strike = { id: "s", name: "Strike", activation: "action", kind: "damage", range: 5, area: null, attack: 5, average: 8, usable: true };
const heal = { id: "h", name: "Mend", activation: "action", kind: "heal", range: 5, average: 12, usable: true };

test("formulas average dice, brackets and multipliers", () => {
  assert.equal(averageFormula("2d6+3"), 10);
  assert.equal(averageFormula("2 * (1d6 + 1)"), 9);
  assert.equal(averageFormula(""), 0);
});

test("profiles fall back to the defaults", () => {
  assert.equal(normalizeProfile({ temperament: "sneaky", retreat: "half" }).temperament, "aggressive");
  assert.equal(normalizeProfile({ retreat: "half" }).retreat, "half");
  assert.equal(normalizeProfile(undefined).auto, false);
});

test("adjacent units are 5 feet apart", () => assert.equal(gap(unit("a", 1, 0), unit("b", -1, 5)), 5));

test("it attacks the nearer foe and says how far to move", () => {
  const self = unit("ai", -1, 0);
  const r = decide({ self, units: [self, unit("near", 1, 20), unit("far", 1, 50)], options: [strike] }, {});
  assert.equal(r.goal, "attack");
  assert.equal(r.actions[0].targetId, "near");
  assert.equal(r.actions[0].move, 15);
});

test("a supporter helps a hurt ally", () => {
  const self = unit("ai", -1, 0, { role: "supporter" });
  const ally = unit("ally", -1, 5, { hp: { value: 5, max: 40 } });
  const r = decide({ self, units: [self, ally, unit("foe", 1, 10)], options: [strike, heal] }, {});
  assert.equal(r.goal, "support");
  assert.deepEqual([r.actions[0].id, r.actions[0].targetId], ["h", "ally"]);
});

test("it retreats at its retreat point and skips when it cannot act", () => {
  const self = unit("ai", -1, 0, { hp: { value: 10, max: 40 } });
  assert.equal(decide({ self, units: [self], options: [] }, { retreat: "half" }).goal, "retreat");
  const out = decide({ self: { ...self, incapacitated: true }, units: [self], options: [strike] }, {});
  assert.deepEqual([out.goal, out.actions.length], ["skip", 0]);
});

test("downed foes are left alone unless the profile says otherwise", () => {
  const self = unit("ai", -1, 0);
  const down = unit("down", 1, 5, { hp: { value: 0, max: 40 } });
  assert.equal(decide({ self, units: [self, down], options: [strike] }, {}).actions.length, 0);
  assert.equal(decide({ self, units: [self, down], options: [strike] }, { downed: "attack" }).actions.length, 1);
});

test("activities become options, and text-only items do not", () => {
  const o = optionFrom({ activities: [{ type: "save", save: { abilities: ["dex"] }, damage: { parts: [{ formula: "4d6" }] } }],
    range: { type: "feet", value: 60 }, numbers: { dc: 15 } });
  assert.deepEqual([o.kind, o.range, o.average, o.save, o.dc], ["damage", 60, 14, "dex", 15]);
  assert.equal(optionFrom({ activities: [], range: { type: "self" } }), null);
});

test("the GM's choices list every usable option with who it can be aimed at", () => {
  const self = unit("ai", -1, 0);
  const snapshot = { self, units: [self, unit("ally", -1, 5), unit("foe", 1, 50)], options: [strike, heal, { ...strike, id: "no", usable: false }] };
  assert.deepEqual(choicesFor(snapshot, {}).map(c => [c.id, c.targets]), [["s", ["foe"]], ["h", ["ai", "ally"]]]);
});
