import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { characterPlan, levelHistory, leftoverCategory, npcPlan, attackLine, formulaNumber, findOurs, SKILL_MAP } from "../module/migration/n5eb/actors.mjs";
import { convertActors } from "../module/migration/n5eb/convert.mjs";
import { previewBundle } from "../module/migration/n5eb/bundle.mjs";
import { loadOurs } from "../tools/migration/n5eb-match.mjs";

const read = f => JSON.parse(fs.readFileSync(new URL(`./data/n5eb/${f}`, import.meta.url), "utf8"));
const naruto = () => structuredClone(read("naruto-and-rules.json").actor);
const npc = () => read("npc-ultimate-divine-providence.json");
const all = loadOurs();
const pool = type => all.filter(o => o.type === type).map(o => ({ name: o.name, uuid: o.uuid }));
const ours = { classes: pool("class"), subclasses: pool("subclass"), clans: pool("clan") };
const map = JSON.parse(fs.readFileSync(new URL("../module/migration/n5eb/map.json", import.meta.url), "utf8")).entries;

test("MIG1c: Naruto converts to a 4.0 level 3 Ninjutsu Specialist of the Uzumaki clan, keeping scores and Ryo", () => {
  const n = naruto();
  n.ownership = { default: 0, oldKaz: 3 };
  const plan = characterPlan(n, { ids: { oldKaz: "newKaz" }, ours, map });
  assert.equal(plan.level, 3);
  assert.equal(plan.to.class.name, "Ninjutsu Specialist");
  assert.equal(plan.to.clan.name, "Uzumaki", "Uzumaki Clan → Uzumaki");
  assert.deepEqual(plan.missing, []);
  assert.equal(plan.data._id, n._id, "same id, so scene tokens link back up");
  assert.equal(plan.data.type, "character");
  assert.deepEqual(plan.data.ownership, { default: 0, newKaz: 3 });
  assert.equal(plan.data.system.abilities.str.value, n.system.abilities.str.value);
  assert.equal(plan.data.system.currency.ryo, 100);
  assert.equal(plan.data.flags.n5e.abilityBase.method, "manual", "no starting-scores prompt");
  assert.equal(plan.data.prototypeToken.texture.src, n.prototypeToken.texture.src);
  assert.ok(!("flags" in plan.data.prototypeToken), "no dnd5e token flags");
  assert.ok(plan.leftovers.jutsu.some(j => j.name === "Rasengan"));
  assert.ok(plan.leftovers.backgrounds.some(b => b.name === "Student"));
  const all = Object.values(plan.leftovers).flat().map(l => l.name);
  assert.ok(!all.includes("Ninjutsu Specialist") && !all.includes("Uzumaki Clan"), "class and clan themselves aren't leftovers");
  assert.ok(plan.history.some(h => h.text === "HP: maximum" && h.level === 1));
});

test("MIG1c: without a 4.0 class or clan, their old features are listed and the class is reported missing", () => {
  const n = naruto();
  for ( const i of n.items ) if ( i.type === "class" ) i.name = "Puppet Master";
  const plan = characterPlan(n, { ours: { ...ours, classes: [] } });
  assert.deepEqual(plan.missing, ["class"]);
  assert.equal(leftoverCategory({ type: "feat", system: { type: { value: "class" } } }, { classOk: false }), "features");
  assert.equal(leftoverCategory({ type: "feat", system: { type: { value: "class" } } }), null);
  assert.equal(leftoverCategory({ type: "feat", system: { type: { value: "race" } } }, { clanOk: false }), "features");
  assert.equal(leftoverCategory({ type: "spell", _stats: { compendiumSource: "Compendium.n5eb.t7-jutsus.Item.x" } }), "thirdParty");
  assert.equal(leftoverCategory({ type: "feat", _id: "f", flags: { dnd5e: { advancementOrigin: "cm1.adv" } } }, { classmodIds: new Set(["cm1"]) }), "classmods");
  assert.equal(leftoverCategory({ type: "weapon" }), "items");
  assert.equal(leftoverCategory({ type: "feat", system: { type: { value: "background" } } }), "backgrounds");
  assert.equal(leftoverCategory({ type: "feat", system: { type: { value: "feat" } } }), "feats");
  assert.equal(findOurs({ name: "Nope" }, ours.classes), null);
  assert.equal(SKILL_MAP.ccl, "cha"); assert.equal(SKILL_MAP.nsh, "nin"); assert.equal(SKILL_MAP.cra, null);
});

test("MIG1c: the N5eB level-up history becomes readable lines by level", () => {
  const actor = { items: [
    { _id: "c1", type: "class", name: "Scout-Nin", system: { advancement: [
      { type: "HitPoints", value: { 1: "max", 2: "avg", 3: 7 } },
      { type: "ItemChoice", title: "Scout Maneuvers", level: 3, value: { added: { 3: { m1: "Compendium.n5eb.class.Item.a", m2: "Compendium.n5eb.class.Item.b" } } } },
      { type: "AbilityScoreImprovement", level: 4, value: { type: "asi", assignments: { dex: 1, con: 1 } } },
      { type: "AbilityScoreImprovement", level: 8, value: { type: "feat", feat: { f1: "Compendium.n5eb.feats.Item.f" } } },
      { type: "Trait", title: "Skill Proficiencies", level: 1, value: { chosen: ["skills:ste", "skills:ccl"] } },
      { type: "Subclass", level: 3, value: { document: "s1", uuid: "Compendium.n5eb.subclass.Item.s" } }] } },
    { _id: "m1", type: "feat", name: "Back Off!" }, { _id: "m2", type: "feat", name: "Flank" },
    { _id: "f1", type: "feat", name: "Elemental Adept" }, { _id: "s1", type: "subclass", name: "Assault Scout" }] };
  const h = levelHistory(actor).map(l => `${l.level}: ${l.text}`);
  assert.deepEqual(h, ["1: HP: maximum", "1: Skill Proficiencies: Stealth skill, Chakra Control skill", "2: HP: average", "3: HP: rolled 7",
    "3: Chose Scout Maneuvers: Back Off!, Flank", "3: Subclass: Assault Scout", "4: Ability increase: +1 Dexterity, +1 Constitution", "8: Feat instead of ability increase: Elemental Adept"]);
  assert.deepEqual(levelHistory({ items: [] }), []);
});

test("MIG1c: NPCs keep their numbers; attacks and features become text features", () => {
  const plan = npcPlan(npc());
  const d = plan.data;
  assert.equal(d.type, "npc");
  assert.equal(d.system.details.build, "character");
  assert.equal(d.system.details.level, 1);
  assert.equal(d.system.details.rank, "E");
  assert.equal(d.system.hpMax, 350);
  assert.deepEqual(d.system.attributes.ac, { calc: "flat", flat: 18 }, "17 + @details.cr at CR 1");
  assert.equal(d.items.length, 6);
  const maw = d.items.find(i => i.name === "Dragon Maw");
  assert.equal(maw.system.category, "npcStrikes");
  assert.match(maw.system.description, /Melee attack \+13 · 3d6 \+ 9 bludgeoning/);
  assert.ok(d.items.every(i => i.type === "feat" && i.flags.n5e.n5ebImport.textFeature));
  assert.equal(formulaNumber("17 + @details.cr", { "details.cr": 4 }), 21);
  assert.equal(formulaNumber("@abilities.dex.mod + 12", { "abilities.dex.mod": 3 }), 15);
  assert.equal(formulaNumber("1d4 + 2"), null);
  assert.equal(attackLine({ system: { actionType: "rwak", attack: { bonus: 5 }, damage: { parts: [["1d8 + 3", "piercing"]] } } }), "Ranged attack +5 · 1d8 + 3 piercing");
});

test("MIG1c: the import creates the actor, the 4.0 clan, then levels the 4.0 class 1 → 3 with open picks, full HP and chakra", async () => {
  const n = naruto();
  const u = [{ _id: "oldKaz", name: "Kaz", role: 1, character: n._id }];
  const bundle = { users: u, actors: [n, npc()] };
  const ninSpec = ours.classes.find(c => c.name === "Ninjutsu Specialist");
  const sub = ours.subclasses[0];
  const calls = [];
  const world = new Map();
  const makeActor = data => {
    const items = [];
    items.get = id => items.find(i => i.id === id);
    const actor = { id: data._id, data, items, system: { hp: { max: 31 }, cp: { max: 40 } },
      createEmbeddedDocuments: async (type, docs) => docs.map((d, i) => { const it = { ...d, id: `${d.type}-${items.length + i}`, type: d.type, name: d.name }; items.push(it); return it; }),
      update: async changes => { actor.updated = changes; } };
    world.set(data._id, actor);
    return actor;
  };
  const api = {
    existing: () => new Set(world.keys()),
    createActor: async data => makeActor(data),
    resolve: async uuid => ({ uuid, name: uuid === ninSpec.uuid ? "Ninjutsu Specialist" : uuid.includes("clans") ? "Uzumaki" : "Sub", toObject: () => ({ type: uuid.includes("clans") ? "clan" : "class", name: "x", flags: { n5e: { clanSetup: { version: 1 } } } }) }),
    level: {
      freshClassData: doc => ({ type: "class", name: doc.name, system: { levels: 1 } }),
      stepsForLevel: ({ level }) => [{ type: "pools", id: "pools" }, { type: "feature", id: `f${level}` }, { type: "asi", id: "asi" },
        ...(level === 2 ? [{ type: "subclass", id: "class:subclass", uuids: [sub.uuid] }, { type: "option", id: "opt", title: "Molding" }] : [])],
      subclassSteps: (doc, level) => [{ type: "feature", id: `sub${level}` }],
      applyLevel: async (actor, cls, level, steps, sel) => { calls.push({ level, steps: steps.map(s => s.id), sel }); }
    },
    assignCharacter: async (userId, actorId) => calls.push({ assign: [userId, actorId] })
  };
  const r = await convertActors(bundle, api, { ids: { oldKaz: "newKaz" }, ours, map });
  assert.equal(r.characters.length, 1); assert.equal(r.npcs.length, 1); assert.deepEqual(r.failed, []);
  const actor = world.get(n._id);
  assert.equal(actor.items[0].type, "clan", "clan before class");
  assert.deepEqual(actor.items[0].flags.n5e.clanAppliedLevels, []);
  assert.ok(!actor.items[0].flags.n5e.clanSetup, "clan setup left for the player");
  const levels = calls.filter(c => c.level);
  assert.deepEqual(levels.map(c => c.level), [1, 2, 3]);
  assert.deepEqual(levels[0].steps, ["f1"], "ASI, pools and jutsu are not applied");
  assert.deepEqual(levels[1].steps, ["f2", "class:subclass", "opt"], "subclass step kept (empty: Naruto had none in N5eB)");
  assert.deepEqual(levels[1].sel, {});
  assert.equal(actor.updated["system.hp.value"], 31); assert.equal(actor.updated["system.cp.value"], 40);
  assert.ok(actor.updated["flags.n5e.n5ebImport.pendingChoices"].some(p => /Level 2: choose a Ninjutsu Specialist subclass/.test(p)));
  assert.ok(actor.updated["flags.n5e.n5ebImport.pendingChoices"].some(p => /Level 2: Molding/.test(p)));
  assert.ok(actor.data.flags.n5e.n5ebImport.leftovers.jutsu.length > 0, "leftovers stored for the Conversion Notes");
  assert.deepEqual(calls.find(c => c.assign).assign, ["newKaz", n._id], "the player gets the character back");
  const again = await convertActors(bundle, api, { ids: {}, ours, map });
  assert.equal(again.skipped, 2); assert.equal(again.characters.length, 0);
  // A matched subclass is placed at its level.
  calls.length = 0; world.clear();
  const withSub = naruto();
  withSub.items.push({ _id: "sb", type: "subclass", name: sub.name, system: {} });
  await convertActors({ users: [], actors: [withSub] }, api, { ours, map });
  assert.deepEqual(calls.find(c => c.level === 2).sel, { "class:subclass": [sub.uuid] });
  assert.ok(calls.find(c => c.level === 2).steps.includes("sub2"));
});

test("MIG1c: the preview shows what each character becomes in 4.0", () => {
  const p = previewBundle({ users: [], actors: [naruto(), npc()] }, { ours, map });
  const c = p.characters[0];
  assert.deepEqual(c.to, { class: "Ninjutsu Specialist", subclass: "", clan: "Uzumaki" });
  assert.ok(c.classOk && c.clanOk && c.subclassOk);
  assert.ok(c.leftovers > 5);
  assert.equal(p.npcs, 1);
  assert.equal(p.actorsFresh, 2);
});
