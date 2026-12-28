import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { N5E_HOOKS, callHook, callPreHook } from "../module/hooks.mjs";
import { parseBonus, bonusAfterRoll, outcomeLine } from "../module/rules/post-bonus.mjs";
import { addCardResult } from "../module/rules/action-card.mjs";
import { atRollParts, AT_ROLL_PATTERN, parseRollLink } from "../module/rules/enrichers.mjs";
import { auraRings, RING_COLOURS } from "../module/rules/aura-rings.mjs";
import { smokeBatch, QUENCH_BATCH } from "../module/testing/quench.mjs";
import { diceColorset, fxPlan, FX_MODES, DISCIPLINE_DICE } from "../module/integrations/fx-rules.mjs";
import N5E from "../module/config/index.mjs";

test("HOOK1: every hook is documented in docs/API.md; calling them is safe with or without Foundry", () => {
  const doc = fs.readFileSync(new URL("../docs/API.md", import.meta.url), "utf8");
  for ( const name of Object.keys(N5E_HOOKS) ) {
    assert.match(name, /^n5e\./);
    assert.ok(doc.includes(`\`${name}\``), `${name} in docs/API.md`);
  }
  const before = globalThis.Hooks;
  try {
    delete globalThis.Hooks;
    callHook("n5e.rolled", 1);
    assert.equal(callPreHook("n5e.preApplyDamage", 1), true, "no Foundry: the step goes on");
    const heard = [];
    globalThis.Hooks = { callAll: (n, ...a) => heard.push([n, ...a]), call: () => false };
    callHook("n5e.rolled", "m");
    assert.deepEqual(heard, [["n5e.rolled", "m"]]);
    assert.equal(callPreHook("n5e.preApplyDamage", {}), false, "a listener returned false");
    globalThis.Hooks = { callAll: () => { throw new Error("bad listener"); }, call: () => { throw new Error("bad"); } };
    const err = console.error; console.error = () => {};
    try { callHook("n5e.rolled"); assert.equal(callPreHook("n5e.preApplyDamage"), true, "a broken listener doesn't stop the step"); }
    finally { console.error = err; }
  } finally { globalThis.Hooks = before; }
  const sources = ["module/dice/roll.mjs", "module/workflow/cast.mjs", "module/workflow/apply-damage.mjs", "module/workflow/action-card.mjs", "module/workflow/post-bonus.mjs"]
    .map(f => fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8")).join("\n");
  for ( const name of ["n5e.preRollMessage", "n5e.rolled", "n5e.bonusAdded", "n5e.jutsuCast", "n5e.actionCardCreated", "n5e.actionCardResult", "n5e.preApplyDamage", "n5e.damageApplied", "n5e.conditionInflicted"] ) {
    assert.ok(sources.includes(`"${name}"`), `${name} is called`);
  }
});

test("POST1: a bonus after the roll raises the total, re-reads the DC and is kept in the breakdown", () => {
  assert.equal(parseBonus("2"), "2"); assert.equal(parseBonus(" +1d4 "), "1d4"); assert.equal(parseBonus("-1"), "-1");
  assert.equal(parseBonus("1d4 + 1"), "1d4+1"); assert.equal(parseBonus("abc"), ""); assert.equal(parseBonus("2*3"), ""); assert.equal(parseBonus(""), "");
  const save = { kind: "save", total: 13, natural: 9, dc: 15, degree: 1, bonus: 4, fourTier: false, breakdown: { parts: [{ label: "Dex", value: 4 }] }, label: "Dex save" };
  const next = bonusAfterRoll(save, { value: 2, label: "Bless", formula: "1d4" });
  assert.equal(next.total, 15); assert.equal(next.degree, 2, "meets the DC: success"); assert.equal(next.bonus, 6);
  assert.deepEqual(next.breakdown.parts.at(-1), { label: "Bless (added after the roll)", value: 2 });
  assert.deepEqual(next.bonusAfter, [{ label: "Bless", formula: "1d4", value: 2 }]);
  assert.equal(outcomeLine(next), "vs DC 15: Success");
  assert.equal(save.total, 13, "the original data isn't changed");
  const four = bonusAfterRoll({ ...save, fourTier: true }, { value: 7 });
  assert.equal(outcomeLine(four), "vs DC 15: Critical Success");
  const attack = bonusAfterRoll({ kind: "attack", total: 14, natural: 12, bonus: 2 }, { value: -1, label: "" });
  assert.equal(attack.total, 13); assert.equal(attack.degree, null); assert.equal(attack.breakdown.parts[0].label, "Bonus (added after the roll)");
  // The new message replaces the original on its card (as a Will of Fire reroll does).
  const card = { sections: ["attack", "saves"], results: { attack: { total: 14, messageId: "m1" }, saves: { a: { 0: { degree: 1, messageId: "s1" } } } } };
  assert.equal(addCardResult(card, { section: "attack", result: { total: 13, messageId: "m2", replaces: "m1" } }).attack.total, 13);
  assert.equal(addCardResult(card, { section: "saves", targetUuid: "a", result: { degree: 2, effect: "0", messageId: "s2", replaces: "s1" } }).saves.a["0"].degree, 2);
});

test("LINK1: @Check, @Save, @Damage and @Heal read like the [[/…]] links", () => {
  assert.deepEqual(atRollParts("Make a @Save[dex dc=15]{Dodge the rocks} now"), ["save", "dex dc=15", "Dodge the rocks"]);
  assert.deepEqual(atRollParts("@Damage[2d6 fire]"), ["damage", "2d6 fire", null]);
  assert.equal(atRollParts("@Condition[bruised]"), null);
  assert.equal([..."@Check[prc] and @Heal[2d8]".matchAll(new RegExp(AT_ROLL_PATTERN.source, "g"))].length, 2);
  const ctx = { abilities: N5E.abilities, skills: N5E.skills, toolkits: N5E.toolkits, damageTypes: N5E.damageTypes, conditions: N5E.conditions,
    states: N5E.states, disciplines: N5E.disciplines, conditionText: N5E.conditionText, dcFor: () => 14 };
  const [kind, args] = atRollParts("@Save[dex dc=15]");
  const spec = parseRollLink(kind, args, ctx);
  assert.equal(spec.dc, 15);
  assert.ok(parseRollLink(...atRollParts("@Check[prc dc=12]").slice(0, 2), ctx));
});

test("AURA2: one ring per active aura, coloured by who it affects, largest first", () => {
  const rings = auraRings([{ name: "Aura of Power", aura: { radius: 10, who: "friendly" } }, { name: "Miasma", aura: { radius: 30, who: "hostile" } },
    { name: "Bad", aura: { radius: 0 } }, { name: "Wide", aura: { radius: 15, who: "all" } }], 20);
  assert.deepEqual(rings.map(r => [r.radius, r.colour]), [[600, RING_COLOURS.hostile], [300, RING_COLOURS.all], [200, RING_COLOURS.friendly]]);
  assert.equal(rings[2].label, "Aura of Power · 10 ft · allies");
  assert.deepEqual(auraRings([], 20), []); assert.deepEqual(auraRings(null, 20), []);
});

test("TEST2: the Quench batch's checks run against a world", async () => {
  const its = [];
  const ctx = { describe: (n, fn) => fn(), it: (n, fn) => its.push([n, fn]), assert };
  const env = {
    game: { system: { id: "n5e" }, packs: Object.assign([...Array(11)].map((_, i) => ({ metadata: { packageName: "n5e" }, i })), { get: () => ({ getIndex: async () => ({ size: 968 }) }) }),
      settings: { settings: new Map([["n5e.tokenHudLayout", { default: "radial" }]]) }, n5e: { api: { runSmokeTests: async () => [1, 2, 3, 4, 5] } } },
    CONFIG: { N5E, Actor: { sheetClasses: { character: { "n5e.Dossier": { id: "n5e.N5eDossierSheet", default: true } } } } }
  };
  smokeBatch(ctx, env);
  assert.equal(QUENCH_BATCH, "n5e.smoke");
  assert.ok(its.length >= 7);
  for ( const [name, fn] of its.slice(0, 4) ) await Promise.resolve().then(fn).catch(e => assert.fail(`${name}: ${e.message}`));
});

test("FX1: discipline dice colours and Sequencer plans", () => {
  assert.equal(diceColorset("nin"), "n5e-nin"); assert.equal(diceColorset("buki"), "n5e-buki"); assert.equal(diceColorset("str"), null);
  assert.ok(Object.values(DISCIPLINE_DICE).every(c => /^#/.test(c.background)));
  assert.deepEqual(fxPlan({ file: "a.webm", mode: "projectile" }, "c", ["t1", "t2"]), [{ file: "a.webm", at: "c", to: "t1" }, { file: "a.webm", at: "c", to: "t2" }]);
  assert.deepEqual(fxPlan({ file: "a.webm", mode: "target" }, "c", ["t1"]), [{ file: "a.webm", at: "t1" }]);
  assert.deepEqual(fxPlan({ file: "a.webm", mode: "self" }, "c", ["t1"]), [{ file: "a.webm", at: "c" }]);
  assert.deepEqual(fxPlan({ file: "a.webm" }, "c", []), [{ file: "a.webm", at: "c" }], "no targets: on the caster");
  assert.deepEqual(fxPlan({ file: " " }, "c", ["t"]), []); assert.deepEqual(fxPlan(null, "c", []), []);
  assert.deepEqual(Object.keys(FX_MODES), ["projectile", "target", "self"]);
});
