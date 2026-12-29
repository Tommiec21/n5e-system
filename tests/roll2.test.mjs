import { test } from "node:test";
import assert from "node:assert/strict";
import { gatherElements, contextualRoll, spentByRoll, spendUpdate, usesLeft, ELEMENT_KEYS } from "../module/rules/elements.mjs";
import { readChoice } from "../module/rules/roll-math.mjs";
import { d20DialogHTML } from "../module/dice/roll-dialog.mjs";
import { describeRule } from "../module/rules/plain-language.mjs";
import { inspectD20 } from "../module/rules/roll-inspector.mjs";
import { makeActor } from "./helpers/actor.mjs";

const source = (rules, extra = {}) => ({ uuid: "Actor.a.ActiveEffect.e1", name: "Calm Mind", type: "base", flags: { n5e: { rules, ...extra } } });
const withSources = (...sources) => {
  const actor = makeActor({ name: "Himari" });
  const effects = sources.map(s => ({ ...s, disabled: false, isSuppressed: false, active: true, transfer: true, parent: actor }));
  Object.defineProperty(actor, "appliedEffects", { value: effects, configurable: true });
  actor.effects = effects;
  return actor;
};
const spec = { kind: "check", type: "skill", key: "ste", label: "Stealth" };

test("ROLL2: substituteRoll is a rule element; required beats offered, then the higher value", () => {
  assert.ok(ELEMENT_KEYS.includes("substituteRoll"));
  const actor = withSources(source([{ key: "substituteRoll", selector: "check", value: 10, optional: true }, { key: "substituteRoll", selector: "check", value: 8 }]));
  const fx = contextualRoll(actor, spec);
  assert.deepEqual(fx.substitute, { value: 8, label: "Calm Mind", optional: false });
  const offered = contextualRoll(withSources(source([{ key: "substituteRoll", selector: "check", value: 10, optional: true }])), spec);
  assert.equal(offered.substitute.optional, true);
  assert.equal(contextualRoll(withSources(source([{ key: "substituteRoll", selector: "attack", value: 10 }])), spec).substitute, null, "selector");
});

test("ROLL2: the roll dialog offers an optional substitute and reads the tick", () => {
  const html = d20DialogHTML({ parts: [], substitute: { value: 10, label: "Calm Mind" } });
  assert.match(html, /name="substitute"/);
  assert.match(html, /Count the d20 as 10 \(Calm Mind\)/);
  assert.equal(readChoice({ substitute: true }, []).substitute, true);
  assert.equal(readChoice({}, []).substitute, false);
});

test("ROLL2: limited uses: matched once, spent, then only that element is off", () => {
  const rules = [{ key: "modifier", selector: "check", value: 2, uses: 1, label: "Focus" }, { key: "modifier", selector: "check", value: 1, label: "Steady" }];
  const s = source(rules);
  const gathered = gatherElements(withSources(s), spec);
  assert.equal(gathered.length, 2);
  const refs = spentByRoll(gathered);
  assert.deepEqual(refs, [{ uuid: s.uuid, index: 0, uses: 1 }]);
  const update = spendUpdate(s, [0]);
  assert.deepEqual(update, { "flags.n5e.spent": { 0: 1 } });
  const after = source(rules, { spent: { 0: 1 } });
  assert.equal(usesLeft(rules[0], after, 0), 0);
  const left = gatherElements(withSources(after), spec);
  assert.deepEqual(left.map(g => g.label), ["Steady"], "the spent element is off; the rest of the effect stays");
  assert.equal(usesLeft(rules[1], after, 1), Infinity);
});

test("ROLL2: an unticked modifier or an offered substitute not taken isn't spent", () => {
  const rules = [{ key: "modifier", selector: "check", value: 2, uses: 1, label: "Focus" }, { key: "substituteRoll", selector: "check", value: 10, optional: true, uses: 1 }];
  const gathered = gatherElements(withSources(source(rules)), spec);
  assert.deepEqual(spentByRoll(gathered, { removedLabels: ["Focus"], substituteTaken: false }), []);
  assert.equal(spentByRoll(gathered, { substituteTaken: true }).length, 2);
});

test("ROLL2: plain language and the roll inspector", () => {
  assert.equal(describeRule({ key: "substituteRoll", selector: "check", value: 10, optional: true, uses: 1 }),
    describeRule({ key: "substituteRoll", selector: "check", value: 10, optional: true, uses: 1 }));
  assert.match(describeRule({ key: "substituteRoll", selector: "check", value: 10, optional: true, uses: 1 }), /Count the d20 as 10 on .*\(offered in the roll dialog\).*1 use/);
  const vm = inspectD20({ kind: "check", natural: 10, total: 14, substitute: { value: 10, label: "Calm Mind" }, breakdown: { parts: [] } });
  assert.equal(vm.dice.substitute, "10 (Calm Mind)");
});
