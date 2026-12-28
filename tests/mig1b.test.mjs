import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { EXPORT_MACRO, BUNDLE_FORMAT, validateBundle, mapUsers, remapOwnership, ownerOf, characterSummary, previewBundle,
  folderLevels, prepareDocument, importFoundryDocuments, FOUNDRY_COLLECTIONS } from "../module/migration/n5eb/bundle.mjs";

// Real N5eB data (descriptions stripped): the premade Naruto Uzumaki character and one rules journal.
const fixture = JSON.parse(fs.readFileSync(new URL("./data/n5eb/naruto-and-rules.json", import.meta.url), "utf8"));

function bundle() {
  const naruto = { ...structuredClone(fixture.actor), ownership: { default: 0, oldPlayer: 3, oldGM: 3 } };
  return {
    format: BUNDLE_FORMAT, version: 1, system: "n5eb", systemVersion: "3.1.1", world: { id: "konoha", title: "Konoha Nights" }, exported: "2026-12-28T10:00:00Z",
    users: [{ _id: "oldGM", name: "King", role: 4 }, { _id: "oldPlayer", name: "Kaz", role: 1 }, { _id: "oldNew", name: "Rin", role: 2 }],
    folders: [{ _id: "child", name: "Missions", type: "JournalEntry", folder: "parent" }, { _id: "parent", name: "Campaign", type: "JournalEntry", folder: null },
      { _id: "pack", name: "Packs", type: "Compendium", folder: null }],
    actors: [naruto, { _id: "npc1", name: "Bandit", type: "npc", items: [], ownership: { default: 0 } }],
    items: [{ _id: "it1", name: "Kunai", type: "weapon" }],
    journal: [{ ...structuredClone(fixture.journal), ownership: { default: 2, oldPlayer: 3 } }],
    scenes: [{ _id: "sc1", name: "Gate", tokens: [{ _id: "tk1", actorId: naruto._id, actorLink: false, delta: { _id: "tk1", name: "Naruto (clone)", system: { attributes: { hp: { value: 3 } } }, items: [{ name: "x" }] } }] }],
    tables: [{ _id: "tb1", name: "Loot", results: [{ _id: "r1", type: "document", name: "Rasengan", documentUuid: "Compendium.n5eb.jutsus.Item.abc" }, { _id: "r2", type: "text", name: "Nothing" }] }],
    playlists: [{ _id: "pl1", name: "Battle", sounds: [] }],
    macros: [{ _id: "m1", name: "Midi roll", type: "script", command: "MidiQOL.completeItemUse(item)" }, { _id: "m2", name: "Hello", type: "script", command: "ui.notifications.info('hi')" }],
    cards: []
  };
}

test("MIG1b: the export macro runs in an N5eB world, saves one file and changes nothing", async () => {
  let saved = null, note = "";
  const coll = docs => ({ contents: docs.map(d => ({ id: d._id, toObject: () => structuredClone(d) })) });
  const b = bundle();
  const game = { user: { isGM: true }, system: { id: "n5eb", version: "3.1.1" }, version: "13.351", world: { id: "konoha", title: "Konoha Nights" },
    users: { contents: b.users.map(u => ({ id: u._id, name: u.name, role: u.role, character: null, color: { css: "#fff" }, avatar: "" })) },
    folders: coll(b.folders), actors: coll(b.actors), items: coll(b.items), journal: coll(b.journal), scenes: coll(b.scenes), tables: coll(b.tables),
    playlists: coll(b.playlists), macros: coll(b.macros), cards: coll(b.cards) };
  const ctx = { game, ui: { notifications: { info: m => { note = m; }, warn: () => {} } },
    foundry: { utils: { saveDataToFile: (data, type, name) => { saved = { data, type, name }; } } } };
  vm.createContext(ctx);
  vm.runInContext(EXPORT_MACRO, ctx);
  await new Promise(r => setTimeout(r, 10));
  assert.equal(saved.name, "konoha-n5eb-export.json");
  const out = JSON.parse(saved.data);
  assert.deepEqual(validateBundle(out), []);
  assert.equal(out.actors[0].name, "Naruto Uzumaki");
  assert.equal(out.users.length, 3);
  assert.match(note, /2 actors, 1 items, 1 journal/);
});

test("MIG1b: only N5eB exports are accepted", () => {
  assert.deepEqual(validateBundle(bundle()), []);
  assert.match(validateBundle({})[0], /isn't an N5eB export/);
  assert.match(validateBundle({ ...bundle(), system: "dnd5e" })[0], /dnd5e/);
  assert.match(validateBundle({ ...bundle(), version: 9 })[0], /Update N5e/);
  assert.match(validateBundle({ ...bundle(), scenes: {} })[0], /scenes/);
  assert.match(validateBundle(null)[0], /isn't an export/);
});

test("MIG1b: owners are matched by name; missing players listed (never a GM)", () => {
  const { ids, missing } = mapUsers(bundle().users, [{ _id: "newGM", name: "king", role: 4 }, { _id: "newKaz", name: "Kaz ", role: 1 }]);
  assert.deepEqual(ids, { oldGM: "newGM", oldPlayer: "newKaz" });
  assert.deepEqual(missing.map(u => u.name), ["Rin"]);
  assert.deepEqual(remapOwnership({ default: 2, oldPlayer: 3, ghost: 3 }, ids), { default: 2, newKaz: 3 });
  assert.equal(ownerOf({ ownership: { oldGM: 3, oldPlayer: 3 } }, bundle().users), "Kaz");
});

test("MIG1b: the preview lists counts, characters (class, clan, level, 4.0 version) and missing players", () => {
  const ours = { classes: [{ name: "Ninjutsu Specialist", uuid: "c" }], subclasses: [], clans: [{ name: "Uzumaki", uuid: "u" }] };
  const p = previewBundle(bundle(), { users: [{ _id: "newGM", name: "King", role: 4 }], existing: { journal: new Set([fixture.journal._id]) }, ours });
  assert.equal(p.world, "Konoha Nights");
  const j = p.collections.find(c => c.key === "journal");
  assert.deepEqual([j.total, j.fresh], [1, 0]);
  assert.equal(p.collections.find(c => c.key === "folders").total, 3);
  const naruto = p.characters[0];
  assert.deepEqual([naruto.name, naruto.owner, naruto.level, naruto.class, naruto.clan], ["Naruto Uzumaki", "Kaz", 3, "Ninjutsu Specialist", "Uzumaki Clan"]);
  assert.ok(naruto.classOk && naruto.clanOk && naruto.subclassOk, "Uzumaki Clan matches the 4.0 Uzumaki clan");
  assert.equal(characterSummary(bundle().actors[0], bundle().users, { classes: [], clans: [] }).classOk, false);
  assert.equal(p.npcs, 1);
  assert.deepEqual(p.missingPlayers, ["Kaz", "Rin"]);
  assert.deepEqual(p.later.map(l => l.total), [2, 1]);
});

test("MIG1b: documents are prepared for N5e: owners, system pages, dnd5e macros, pack table results, token deltas", () => {
  const ids = { oldPlayer: "newKaz" };
  const b = bundle();
  const j = prepareDocument("journal", b.journal[0], ids);
  assert.deepEqual(j.ownership, { default: 2, newKaz: 3 });
  assert.deepEqual(j.pages.map(p => p.type), ["text", "text"], "the N5eB rule page becomes a text page");
  assert.equal(j.pages[1].flags.n5e.n5ebPageType, "rule");
  assert.ok(!("system" in j.pages[1]));
  assert.equal(j.flags.n5e.n5ebImport.id, fixture.journal._id);
  const m = prepareDocument("macros", b.macros[0], ids);
  assert.match(m.command, /^\/\/ Imported from N5eB/);
  assert.equal(m.flags.n5e.n5ebImport.dnd5e, true);
  assert.equal(prepareDocument("macros", b.macros[1], ids).command, "ui.notifications.info('hi')");
  const t = prepareDocument("tables", b.tables[0], ids);
  assert.deepEqual([t.results[0].type, t.results[0].documentUuid, t.results[0].description], ["text", null, "Rasengan"]);
  const s = prepareDocument("scenes", b.scenes[0], ids);
  assert.deepEqual(s.tokens[0].delta, { _id: "tk1", name: "Naruto (clone)", img: null });
  assert.equal(prepareDocument("folders", b.folders[2], ids), null, "compendium folders are skipped");
  assert.equal(b.journal[0].pages[1].type, "rule", "the export itself is not changed");
});

test("MIG1b: folders come parents first; import keeps ids, skips existing, creates missing players, survives a bad document", async () => {
  assert.deepEqual(folderLevels(bundle().folders).map(l => l.map(f => f._id)), [["parent", "pack"], ["child"]]);
  const world = { users: [{ _id: "newGM", name: "King", role: 4 }], docs: Object.fromEntries(FOUNDRY_COLLECTIONS.map(([, c]) => [c, new Map()])) };
  world.docs.Macro.set("m2", { name: "Hello" });
  const calls = [];
  const api = {
    users: () => world.users,
    createUsers: async data => data.map(d => { const u = { _id: `new${d.name}`, name: d.name, role: d.role }; world.users.push(u); return u; }),
    existing: cls => new Set(world.docs[cls].keys()),
    create: async (cls, docs) => {
      calls.push([cls, docs.map(d => d._id)]);
      if ( docs.some(d => d.name === "Broken") ) throw new Error("invalid");
      if ( cls === "Folder" ) for ( const d of docs ) assert.ok(!d.folder || world.docs.Folder.has(d.folder), "parent exists first");
      for ( const d of docs ) world.docs[cls].set(d._id, d);
      return docs.length;
    }
  };
  const b = bundle();
  b.playlists.push({ _id: "pl2", name: "Broken", sounds: [] });
  const r = await importFoundryDocuments(b, api);
  assert.deepEqual(r.createdPlayers, ["Kaz", "Rin"]);
  assert.equal(world.users.find(u => u.name === "Rin").role, 2);
  assert.deepEqual(r.created, { folders: 2, journal: 1, scenes: 1, tables: 1, playlists: 1, macros: 1, cards: 0 });
  assert.deepEqual(r.skipped.macros, 1);
  assert.deepEqual(r.failed.map(f => f.name), ["Broken"]);
  assert.equal(world.docs.JournalEntry.get(fixture.journal._id).ownership.newKaz, 3, "owner remapped to the new player");
  assert.equal(world.docs.Scene.get("sc1").tokens[0].actorId, fixture.actor._id, "token still points at the same actor id");
  const again = await importFoundryDocuments(b, api);
  assert.equal(Object.values(again.created).reduce((a, n) => a + n, 0), 0, "importing again creates nothing new");
  assert.deepEqual(again.createdPlayers, []);
});
