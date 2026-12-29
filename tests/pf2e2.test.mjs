import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { alterDamage, excepted, exceptionsFrom, rerolledInstances } from "../module/rules/damage-alteration.mjs";
import { damagePlan } from "../module/rules/damage.mjs";
import { addCardResult } from "../module/rules/action-card.mjs";
import { grantsOf, missingGrants, grantedBy, pendingChoices, withChoices, shownEffect } from "../module/rules/grants.mjs";
import { triggerOutcomes } from "../module/rules/triggers.mjs";
import { effectsPanelVM } from "../module/rules/effects-panel.mjs";
import { tokenOverrides, tokenUpdate } from "../module/rules/token-effects.mjs";
import { unidentifyUpdate, identifyUpdate, isUnidentified, suggestedDC } from "../module/rules/identify.mjs";
import { newTrade, sideOf, cleanOffer, withOffer, withAccept } from "../module/rules/trade.mjs";
import { battleFormOf, formAC } from "../module/rules/battle-form.mjs";
import { validateConditionalRules } from "../module/rules/effect-authoring.mjs";
import { ELEMENT_KEYS } from "../module/rules/elements.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const read = p => fs.readFileSync(path.join(ROOT, p), "utf8");
const src = (rules, extra = {}) => ({ uuid: "Actor.a.Item.s", name: "Source", flags: { n5e: { rules, ...extra } } });

test("DMG2: damage changed as it's dealt: type, dice, keyword", () => {
  const { parts, notes, keywords } = alterDamage([{ formula: "2d6+3", type: "fire" }, { formula: "1d4", type: "cold" }],
    [{ from: "fire", to: "lightning", dieSize: 8, keyword: "", label: "Storm" }, { to: "", keyword: "fireRelease", label: "Kindle" }]);
  assert.deepEqual(parts.map(p => [p.formula, p.type]), [["2d8+3", "lightning"], ["1d4", "cold"]]);
  assert.deepEqual(keywords, ["fireRelease"]);
  assert.equal(notes.length, 2);
});

test("DMG2: a resistance exception switches it off for damage with a listed keyword", () => {
  const exceptions = exceptionsFrom([src([{ key: "iwrException", kind: "resist", type: "slashing", except: ["bukijutsu"] }])]);
  assert.equal(excepted(exceptions, "resist", "slashing", ["bukijutsu"]).label, "Source");
  assert.equal(excepted(exceptions, "resist", "slashing", ["ninjutsu"]), null);
  const target = { system: { dr: 0, hp: { value: 50, temp: 0, max: 50 }, cp: { value: 50, temp: 0 }, traits: { resist: ["slashing"], immune: [], vuln: [] } } };
  const plain = damagePlan(target, [{ amount: 10, type: "slashing" }]);
  const pierced = damagePlan(target, [{ amount: 10, type: "slashing" }], { exceptions, keywords: ["bukijutsu"] });
  assert.ok(pierced.total > plain.total, `${pierced.total} > ${plain.total}`);
  assert.ok(pierced.steps.some(s => /resistance to slashing doesn't apply/.test(s)));
});

test("DMG2: a reroll keeps each part's type (and its second type) and replaces the old roll on the card", () => {
  assert.deepEqual(rerolledInstances([{ type: "fire" }, { type: "poison", alsoAs: "chakra" }], [7, 5]),
    [{ amount: 7, type: "fire" }, { amount: 5, type: "poison" }, { amount: 5, type: "chakra" }]);
  const card = { sections: ["damage"], results: {} };
  const first = addCardResult(card, { section: "damage", result: { total: 9, effect: null, messageId: "m1" } });
  const second = addCardResult({ ...card, results: first }, { section: "damage", result: { total: 12, effect: null, messageId: "m2", replaces: "m1" } });
  assert.equal(Object.values(second.damage)[0].messageId, "m2");
  assert.throws(() => addCardResult({ ...card, results: first }, { section: "damage", result: { total: 3, effect: null, messageId: "m3" } }));
});

test("EFF2: grants are linked to their source; choices fill {choice:flag}; regeneration lists what stops it", () => {
  const s = src([{ key: "grantItem", uuid: "Compendium.n5e.items.Item.claw" }, { key: "choiceSet", flag: "el", prompt: "Element", from: "damageTypes" },
    { key: "modifier", selector: "damage:{choice:el}", value: 2 }]);
  assert.deepEqual(grantsOf(s), [{ uuid: "Compendium.n5e.items.Item.claw", index: 0, choices: null }]);
  const granted = { id: "g1", flags: { n5e: { grantedBy: { sourceUuid: s.uuid, index: 0 } } } };
  assert.deepEqual(missingGrants(s, [granted]), []);
  assert.equal(missingGrants(s, []).length, 1);
  assert.deepEqual(grantedBy(s.uuid, [granted, { id: "x", flags: {} }]).map(i => i.id), ["g1"]);
  const pending = pendingChoices(s, { damageTypes: { fire: { label: "Fire" }, cold: { label: "Cold" } } });
  assert.deepEqual(pending[0].choices.map(c => c.value), ["fire", "cold"]);
  const answered = src(s.flags.n5e.rules, { choices: { el: "fire" } });
  assert.deepEqual(pendingChoices(answered), []);
  assert.equal(withChoices(answered.flags.n5e.rules[2], answered).selector, "damage:fire");
  const out = triggerOutcomes([{ element: { key: "heal", on: "turnStart", formula: "5", stoppedBy: ["fire", "acid"] }, label: "Regeneration", key: "k" }]);
  assert.deepEqual(out.heal[0].stoppedBy, ["fire", "acid"]);
});

test("EFF2: hidden effects are 'Unknown effect' to players, themselves to the GM", () => {
  const e = { id: "e1", name: "Curse", img: "c.webp", type: "base", statuses: new Set(), flags: { n5e: { hidden: true } }, system: {}, duration: {} };
  assert.equal(shownEffect(e, false).name, "Unknown effect");
  assert.equal(shownEffect(e, true).name, "Curse");
  const player = effectsPanelVM({ name: "X", effects: [e] }, { isGM: false });
  assert.equal(player.sections[0].rows[0].name, "Unknown effect");
  assert.equal(effectsPanelVM({ name: "X", effects: [e] }, { isGM: true }).sections[0].rows[0].name, "Curse");
});

test("TOKEN1: the highest-priority light, image and name; the token's own come back after", () => {
  const o = tokenOverrides([src([{ key: "tokenLight", dim: 20, bright: 10 }, { key: "tokenName", name: "Clone" }]), src([{ key: "tokenLight", dim: 40, priority: 1 }, { key: "tokenImage", img: "form.webp", scale: 1.5 }])]);
  assert.equal(o.light.dim, 40);
  assert.equal(o.name, "Clone");
  assert.deepEqual(o.image, { src: "form.webp", scale: 1.5 });
  const token = { name: "Himari", light: { dim: 0, bright: 0 }, texture: { src: "h.webp", scaleX: 1, scaleY: 1 }, flags: {} };
  const on = tokenUpdate(token, o);
  assert.equal(on.name, "Clone");
  assert.equal(on.texture.src, "form.webp");
  assert.equal(on["flags.n5e.tokenOriginal"].name, "Himari");
  const off = tokenUpdate({ ...token, name: "Clone", flags: { n5e: { tokenOriginal: on["flags.n5e.tokenOriginal"] } } }, {});
  assert.equal(off.name, "Himari");
  assert.equal(off.texture.src, "h.webp");
  assert.equal(off["flags.n5e.tokenOriginal"], null);
  assert.equal(tokenUpdate(token, {}), null, "nothing to do");
});

test("IDENT1: unidentify keeps the real data; identify puts it back", () => {
  const item = { type: "weapon", name: "Kubikiribōchō", img: "k.webp", system: { description: "<p>A great blade.</p>", rank: "B" }, flags: {} };
  const u = unidentifyUpdate(item, { skill: "inv", dc: 21 });
  assert.equal(u.name, "Unidentified weapon");
  assert.equal(u["flags.n5e.identity"].name, "Kubikiribōchō");
  const hidden = { ...item, name: u.name, flags: { n5e: { identity: u["flags.n5e.identity"] } } };
  assert.ok(isUnidentified(hidden));
  assert.equal(identifyUpdate(hidden).name, "Kubikiribōchō");
  assert.equal(identifyUpdate(item), null);
  assert.equal(suggestedDC(item, { B: { identify: 21 } }), 21);
  assert.equal(suggestedDC({ system: {} }, {}), 15);
});

test("TRADE1: offers are checked, a change clears both accepts, both accepts run the exchange", () => {
  let t = newTrade("Actor.a", "Actor.b");
  assert.equal(sideOf(t, "Actor.b"), "b");
  assert.equal(sideOf(t, "Actor.c"), null);
  const offer = cleanOffer({ items: [{ id: "i1", qty: 5 }, { id: "nope", qty: 1 }, { id: "i1", qty: 1 }], ryo: 50 }, { items: [{ id: "i1", qty: 3 }], ryo: 100 });
  assert.deepEqual(offer, { items: [{ id: "i1", qty: 3 }], ryo: 50 });
  assert.throws(() => cleanOffer({ ryo: 500 }, { items: [], ryo: 100 }));
  t = withAccept(t, "a").trade;
  t = withOffer(t, "b", offer);
  assert.deepEqual(t.accepted, { a: false, b: false });
  const once = withAccept(t, "a");
  assert.equal(once.ready, false);
  assert.equal(withAccept(once.trade, "b").ready, true);
  assert.throws(() => withOffer({ ...t, status: "done" }, "a", offer));
});

test("FORM1: the highest-priority form's numbers; AC replaced with its label", () => {
  const form = battleFormOf([src([{ key: "battleForm", label: "Partial Expansion", ac: 18, size: "large", speed: { walk: 40 }, abilities: { str: 5, bogus: 9 } }]),
    src([{ key: "battleForm", label: "Weak", ac: 12 }])]);
  assert.equal(form.label, "Weak", "same priority: the later one");
  const top = battleFormOf([src([{ key: "battleForm", label: "Big", ac: 18, size: "large", speed: { walk: 40 }, abilities: { str: 5, bogus: 9 }, priority: 2 }]), src([{ key: "battleForm", ac: 12 }])]);
  assert.deepEqual([top.ac, top.size, top.speed.walk, top.abilities], [18, "large", 40, { str: 5 }]);
  assert.deepEqual(formAC({ value: 14, parts: [{ label: "Base", value: 14 }] }, top), { value: 18, parts: [{ label: "Big (battle form)", value: 18 }], form: true });
  assert.equal(battleFormOf([src([{ key: "modifier", value: 1 }])]), null);
});

test("PF2E2: every new element is known, authorable, and wired", () => {
  for ( const k of ["substituteRoll", "damageAlteration", "iwrException", "grantItem", "choiceSet", "tokenLight", "tokenImage", "tokenName", "battleForm"] ) assert.ok(ELEMENT_KEYS.includes(k), k);
  validateConditionalRules([{ key: "iwrException", kind: "resist", type: "slashing", except: ["bukijutsu"] }, { key: "battleForm", ac: 18, speed: { walk: 40 } },
    { key: "grantItem", uuid: "Compendium.n5e.x.Item.y" }, { key: "tokenImage", img: "a.webp" }, { key: "heal", on: "turnStart", formula: "5", stoppedBy: ["fire"] }]);
  const entry = read("n5e.mjs");
  for ( const r of ["registerDamageReroll()", "registerGrants()", "registerTokenEffects()", "registerTrade()"] ) assert.ok(entry.includes(r), r);
  assert.match(read("module/applications/actor/character-sheet.mjs"), /identifyContextOptions\(item, owner\)/);
  assert.match(read("templates/actor/designs/shared/header-buttons.hbs"), /data-action="trade"/);
});
