import { test } from "node:test";
import assert from "node:assert/strict";
import { withRolledDice, contributions, outcomeOf, decisiveParts, decisiveText } from "../module/rules/decisive.mjs";
import { resultsFromLinked, cardTargetRows } from "../module/rules/action-card.mjs";
import { rules } from "../module/config/rules.mjs";

const parts = [
  { label: "Dexterity", value: 3 },
  { label: "Proficiency", value: 2 },
  { label: "Bless (1d4)", value: 0, dice: "1d4" },
  { label: "Weakened", value: -2, dice: "-1d4" },
  { label: "Unticked", value: 5, removed: true }
];

test("ROLLINFO1a: dice modifiers record what they rolled, in formula order, with their sign", () => {
  const out = withRolledDice(parts, [3, 2]);
  assert.equal(out[2].rolled, 3);
  assert.equal(out[3].rolled, -2);
  assert.equal(out[4].rolled, undefined, "removed parts aren't in the formula");
  assert.equal(withRolledDice(parts, [3]), parts, "a count mismatch changes nothing");
  assert.deepEqual(contributions(out), [{ label: "Dexterity", value: 3 }, { label: "Proficiency", value: 2 },
    { label: "Bless (1d4)", value: 3 }, { label: "Weakened", value: -2 }]);
});

test("ROLLINFO1a: outcomes for attacks, checks and four-tier saves", () => {
  assert.equal(outcomeOf(15, "attack", { dc: 15, natural: 10 }), "hit");
  assert.equal(outcomeOf(14, "attack", { dc: 15, natural: 10 }), "miss");
  assert.equal(outcomeOf(30, "attack", { dc: 15, natural: 1 }), "fumble");
  assert.equal(outcomeOf(5, "attack", { dc: 15, natural: 19, threshold: 19 }), "crit");
  assert.equal(outcomeOf(12, "check", { dc: 12 }), "pass", "meeting the DC is a success");
  assert.equal(outcomeOf(20, "save", { dc: 15, fourTier: true }), "degree3");
});

test("ROLLINFO1a: a modifier is decisive only when removing it changes the outcome", () => {
  const p = withRolledDice(parts, [3, 2]);
  // total 16 vs AC 14: without Bless (3) it's 13, a miss; without Dex (3) 13, a miss; without Prof (2) 14, still a hit.
  assert.deepEqual(decisiveParts({ total: 16, parts: p, kind: "attack", dc: 14, natural: 10 }), ["Dexterity", "Bless (1d4)"]);
  // A miss turned by a penalty: total 13 vs 14; without Weakened (-2) it would be 15, a hit.
  assert.deepEqual(decisiveParts({ total: 13, parts: p, kind: "attack", dc: 14, natural: 7 }), ["Weakened"]);
  assert.deepEqual(decisiveParts({ total: 30, parts: p, kind: "attack", dc: 14, natural: 20 }), [], "crits don't depend on modifiers");
  assert.deepEqual(decisiveParts({ total: 16, parts: p, kind: "save", dc: 14, forced: true }), [], "an automatic result has none");
  // Four-tier: 19 vs DC 14 is a Critical Success; without Dex (3) 16 is only a Success.
  assert.ok(decisiveParts({ total: 19, parts: p, kind: "save", dc: 14, natural: 9, fourTier: true }).includes("Dexterity"));
  assert.equal(decisiveText(["Bless (1d4)", "Flanking"]), "Decided by Bless (1d4), Flanking");
  assert.equal(decisiveText([]), "");
});

test("ROLLINFO1a: action card rows show the mark where the AC or save is visible", () => {
  const roll = { kind: "attack", total: 16, natural: 10, threshold: 20, targets: [{ uuid: "Actor.a", name: "Bandit", ac: 14 }],
    breakdown: { parts: withRolledDice(parts, [3, 2]) } };
  const [entry] = resultsFromLinked({ roll }, "m1");
  const results = { attack: entry.result };
  const card = { targets: [{ uuid: "Actor.a", name: "Bandit", ac: 14 }] };
  const [row] = cardTargetRows(card, results, { isGM: true, decisive: true });
  assert.equal(row.decisive, "Decided by Dexterity, Bless (1d4)");
  const [hidden] = cardTargetRows(card, results, { visibility: "hideAC", isGM: false, decisive: true });
  assert.equal(hidden.decisive, "", "no mark when the AC is hidden");
  const [off] = cardTargetRows(card, results, { isGM: true, decisive: false });
  assert.equal(off.decisive, "");
  const save = resultsFromLinked({ roll: { kind: "save", dc: 15, actorUuid: "Actor.a", total: 15, natural: 11, degree: 2,
    breakdown: { parts: [{ label: "Con", value: 4 }] } } }, "m2")[0];
  const [saved] = cardTargetRows(card, { saves: { "Actor.a": save.result } }, { isGM: true, decisive: true });
  assert.equal(saved.decisive, "Decided by Con");
});

test("ROLLINFO1a: roll privacy settings sit together under Roll information, with the mark on by default", () => {
  for ( const k of ["npcRollBreakdowns", "hideNpcDamage", "secretChecks", "attackRollVisibility", "challengeVisibility", "rollEditsVisibility", "decisiveMark"] )
    assert.equal(rules[k].group, "rollinfo", k);
  assert.equal(rules.decisiveMark.default, true);
});
