import test from "node:test";
import assert from "node:assert/strict";
import { validateConditionalRules } from "../module/rules/effect-authoring.mjs";
import { ELEMENT_EVENTS, ELEMENT_KEYS } from "../module/rules/elements.mjs";
import { applyAdjustments, adjustValue, adjustmentsFor } from "../module/rules/adjust-modifier.mjs";
import { applyAlterations, alterationsFor, addDice, picks } from "../module/rules/item-alteration.mjs";
import { composeD20 } from "../module/rules/roll-math.mjs";
import { breakdownTooltip } from "../module/view-models/common.mjs";
import { triggersFor } from "../module/rules/triggers.mjs";
import { conditionKeyOf } from "../module/workflow/trig2.mjs";
import { RULE_TRIGGERS } from "../module/rules/plain-language.mjs";
import { makeActor, baseAbilities } from "./helpers/actor.mjs";

test("TRIG2: the new events are known, named in the editor and validated; onCondition limits a condition event", () => {
  for ( const e of ["beforeRoll", "beforeDamageTaken", "conditionApplied", "conditionEnded", "effectCreated", "effectEnded", "roundEnd", "combatEnd"] ) {
    assert.ok(ELEMENT_EVENTS.includes(e), e);
    assert.ok(RULE_TRIGGERS[e], `${e} has a label`);
  }
  assert.ok(validateConditionalRules([{ key: "resource", pool: "fury", amount: 1, on: "conditionApplied", onCondition: "bruised" }]));
  assert.ok(validateConditionalRules([{ key: "note", text: "Round over", on: "roundEnd" }]));
  assert.throws(() => validateConditionalRules([{ key: "note", text: "x", on: "turnEnd", onCondition: "bruised" }]), /onCondition/);
  const source = { id: "f1", name: "Battle Rage", type: "feat", flags: { n5e: { rules: [
    { key: "resource", pool: "fury", amount: 1, on: "conditionApplied", onCondition: "bruised" },
    { key: "note", text: "Any", on: "conditionApplied" }] } } };
  const actor = makeActor({ name: "A", system: { ...structuredClone(baseAbilities) }, items: [source] });
  assert.deepEqual(triggersFor(actor, "conditionApplied", { spec: { condition: "bruised" } }).map(t => t.element.key), ["resource", "note"]);
  assert.deepEqual(triggersFor(actor, "conditionApplied", { spec: { condition: "shaken" } }).map(t => t.element.key), ["note"]);
  assert.equal(conditionKeyOf({ type: "condition", system: { key: "bleed" } }), "bleed");
  assert.equal(conditionKeyOf({ type: "base", statuses: new Set(["prone"]) }), "prone");
  assert.equal(conditionKeyOf({ type: "amp", statuses: new Set(["x"]) }), null);
  assert.equal(conditionKeyOf({ type: "base", name: "Bless" }), null);
});

test("RULE2 adjustModifier: modes, matching by label, the breakdown shows the old value struck through", () => {
  assert.ok(ELEMENT_KEYS.includes("adjustModifier") && ELEMENT_KEYS.includes("itemAlteration"));
  assert.ok(validateConditionalRules([{ key: "adjustModifier", selector: "save", source: "Weakened", mode: "suppress" }]));
  assert.throws(() => validateConditionalRules([{ key: "adjustModifier", selector: "save", source: "Bless", mode: "double", value: 1 }]), /mode/);
  assert.throws(() => validateConditionalRules([{ key: "adjustModifier", selector: "save", mode: "add", value: 1 }]), /source/);
  assert.deepEqual([adjustValue(2, { mode: "add", value: 1 }), adjustValue(2, { mode: "upgrade", value: 4 }), adjustValue(5, { mode: "downgrade", value: 3 }),
    adjustValue(2, { mode: "override", value: 7 }), adjustValue(-2, { mode: "suppress" })], [3, 4, 3, 7, 0]);
  const parts = [{ id: "a", label: "Dex", value: 3, base: true }, { id: "b", label: "Weakened 2", value: -2 }, { id: "c", label: "Bless (1d4)", value: 0, dice: "1d4" }];
  const adj = [{ element: { mode: "suppress", source: "weakened" }, label: "Iron Will" }, { element: { mode: "add", source: "Dex", value: 1 }, label: "Focus" }];
  const out = applyAdjustments(parts, adj);
  assert.deepEqual(out.map(p => p.value), [4, 0, 0]);
  assert.equal(out[1].was, -2); assert.equal(out[1].adjustedBy, "Iron Will");
  assert.equal(out[2], parts[2], "an untouched part is the same object");
  assert.equal(parts[1].value, -2, "the input isn't changed");
  const composed = composeD20(out, {}, "Dex save");
  assert.equal(composed.bonus, 4);
  const tip = breakdownTooltip(composed.breakdown);
  assert.match(tip, /<s>[−-]2<\/s>/); assert.match(tip, /\(Iron Will\)/);
  const source = { id: "f1", name: "Iron Will", type: "feat", flags: { n5e: { rules: [{ key: "adjustModifier", selector: "save", source: "Weakened", mode: "suppress" }] } } };
  const actor = makeActor({ name: "A", system: { ...structuredClone(baseAbilities) }, items: [source] });
  assert.equal(adjustmentsFor(actor, { kind: "save", type: "save", key: "con" }).length, 1);
  assert.equal(adjustmentsFor(actor, { kind: "attack", type: "weaponAttack" }).length, 0);
});

test("RULE2 itemAlteration: changes prepared data only, the same each prepare, and steps aside when the item is rebuilt", () => {
  assert.ok(validateConditionalRules([{ key: "itemAlteration", keyword: "fireRelease", property: "cost", mode: "add", value: -2 }]));
  assert.throws(() => validateConditionalRules([{ key: "itemAlteration", property: "cost", mode: "add", value: 1 }]), /picks items/);
  assert.throws(() => validateConditionalRules([{ key: "itemAlteration", itemType: "jutsu", property: "activation", mode: "add", value: "bonus" }]), /activation/);
  assert.equal(addDice("2d6 + 3", 1), "3d6 + 3"); assert.equal(addDice("d8", 2), "3d8"); assert.equal(addDice("1d4", -3), "1d4");
  const jutsu = { id: "j1", type: "jutsu", name: "Fireball", system: { keywords: new Set(["fireRelease"]), cost: { mode: "chakra", value: 10 },
    target: { range: { value: 60 }, area: { size: 20 } }, uses: { max: "" }, activation: { type: "action" },
    activities: [{ damage: { parts: [{ formula: "4d6", type: "fire" }] } }] } };
  const other = { id: "j2", type: "jutsu", name: "Water Wall", system: { keywords: new Set(["waterRelease"]), cost: { mode: "chakra", value: 8 } } };
  const alts = [
    { element: { key: "itemAlteration", keyword: "fireRelease", property: "cost", mode: "add", value: -2 }, label: "Ember", sourceId: "s" },
    { element: { itemName: "fireball", property: "damageDice", mode: "add", value: 1 }, label: "Ember", sourceId: "s" },
    { element: { itemType: "jutsu", keyword: "fireRelease", property: "activation", mode: "override", value: "bonus" }, label: "Quick", sourceId: "s" },
    { element: { itemType: "jutsu", property: "range", mode: "override", value: 90 }, label: "Reach", sourceId: "j2" }];
  assert.ok(picks(alts[0].element, jutsu) && !picks(alts[0].element, other));
  applyAlterations([jutsu, other], alts);
  applyAlterations([jutsu, other], alts);
  assert.equal(jutsu.system.cost.value, 8, "applied once, not stacking over prepares");
  assert.equal(jutsu.system.activities[0].damage.parts[0].formula, "5d6");
  assert.equal(jutsu.system.activation.type, "bonus");
  assert.equal(jutsu.system.target.range.value, 90);
  assert.equal(other.system.cost.value, 8, "not picked by the keyword");
  assert.ok(!other.n5eAlterations?.length, "the source item doesn't alter itself");
  assert.equal(jutsu.n5eAlterations.length, 4);
  applyAlterations([jutsu], []);
  assert.equal(jutsu.system.cost.value, 10, "the source ended: the item is back to its own data");
  assert.equal(jutsu.system.activities[0].damage.parts[0].formula, "4d6");
  applyAlterations([jutsu], alts.slice(0, 1));
  jutsu.system = { ...jutsu.system, cost: { mode: "chakra", value: 12 } };
  applyAlterations([jutsu], alts.slice(0, 1));
  assert.equal(jutsu.system.cost.value, 10, "rebuilt from an update (12): altered from the new value, the old record dropped");
  const actor = makeActor({ name: "A", system: { ...structuredClone(baseAbilities) }, items: [{ id: "s", name: "Ember", type: "feat", flags: { n5e: { rules: [alts[0].element] } } }] });
  assert.equal(alterationsFor(actor).length, 1);
});
