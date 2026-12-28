import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { normName, nameVariants, matchKeys, coreKey, similarity, targetTypes } from "../module/migration/n5eb/names.mjs";
import { indexOurs, matchRow, buildMap, reportMarkdown, loadOurs } from "../tools/migration/n5eb-match.mjs";

const our = (name, type, folder = "", extra = {}) => ({ pack: "p", id: name, uuid: `Compendium.n5e.p.Item.${normName(name).replace(/ /g, "")}`, name, type, folder, rank: null, disc: [], ...extra });
const row = (name, type, folder = "", extra = {}) => ({ pack: "jutsus", doc: "Item", uuid: `Compendium.n5eb.x.Item.${name}`, name, type, folder, ...extra });

test("MIG1a: names are compared without accents, punctuation, plurals or spacing", () => {
  assert.equal(normName("Hyūga"), "hyuga");
  assert.equal(normName("Fūshin's  Art: Gale!"), "fushins art gale");
  assert.ok(nameVariants("Synthetic Human").includes("jinzo"));
  assert.ok(nameVariants("Water Release: Water Prison Jutsu").includes("water prison"));
  assert.ok(nameVariants("Beast Imitating Art: Bat/Snake").includes("beast imitating art bat"));
  assert.ok(matchKeys("Lightning Release Thunderbolt").some(k => matchKeys("Lightning Release: Thunder Bolt").includes(k)));
  assert.ok(matchKeys("Explosion Release Clay Birds").includes(coreKey("Explosion Release: Clay Bird")) || matchKeys("Explosion Release Clay Birds").some(k => matchKeys("Explosion Release: Clay Bird").includes(k)));
  assert.equal(similarity("abc", "abc"), 1);
  assert.deepEqual(targetTypes("spell"), ["jutsu"]);
  assert.deepEqual(targetTypes("race"), ["clan"]);
  assert.deepEqual(targetTypes("facility"), []);
});

test("MIG1a: exact, alias, suggestion, ambiguity and no-match", () => {
  const ours = [
    our("Rasengan", "jutsu"), our("Hyūga", "clan"), our("Jinzo", "clan"), our("Lightning Release: Thunder Bolt", "jutsu"),
    our("Binding Fury Stance", "jutsu"), our("Brutal Block", "jutsu", "Bukijutsu / Power"), our("Brutal Block", "jutsu", "Bukijutsu / Shinobi Basics"),
    our("Savage Attack", "feat", "Hunter-Nin / Exploits"), our("Hunter-Nin", "class"), our("Inuzuka", "clan"), our("Kujaku Mode", "amp", "Clans")
  ];
  const index = indexOurs(ours);
  assert.equal(matchRow(row("Rasengan", "spell"), index).how, "exact");
  assert.equal(matchRow(row("Rasengan", "feat"), index).how, "none", "type must be compatible");
  assert.equal(matchRow(row("Hyuga", "race"), index).how, "exact", "accents don't count");
  assert.equal(matchRow(row("Synthetic Human", "race"), index).how, "alias");
  assert.equal(matchRow(row("Lightning Release Thunderbolt", "spell"), index).how, "alias");
  const s = matchRow(row("Biding Fury Stance", "spell"), index);
  assert.equal(s.how, "suggest"); assert.equal(s.to.name, "Binding Fury Stance");
  assert.equal(matchRow(row("Brutal Block", "spell", "Bukijutsu / C Rank"), index).how, "ambiguous");
  assert.equal(matchRow(row("Brutal Block", "spell", "Power"), index).to.folder, "Bukijutsu / Power", "folder words decide");
  assert.equal(matchRow({ ...row("Savage Attack", "feat", "Inuzuka / Clan Features"), pack: "clan" }, index).how, "none", "another class's feature is not a match");
  assert.equal(matchRow({ ...row("Kujaku Mode", "feat", "Hoshi / Clan Features"), pack: "clan" }, index).how, "exact", "a shared folder is not an owner");
  assert.equal(matchRow(row("Completely Different", "spell"), index).how, "none");
});

test("MIG1a: the map approves only exact and alias matches; the report numbers what needs review", () => {
  const ours = [our("Rasengan", "jutsu"), our("Binding Fury Stance", "jutsu")];
  const result = buildMap([row("Rasengan", "spell"), row("Biding Fury Stance", "spell"), row("Nope", "spell"), { ...row("Rules", null), doc: "JournalEntry" }], ours);
  assert.equal(result.map["Compendium.n5eb.x.Item.Rasengan"].approved, true);
  assert.equal(result.map["Compendium.n5eb.x.Item.Biding Fury Stance"].approved, false);
  assert.equal(result.byPack.jutsus.total, 3, "journals are not matched");
  const md = reportMarkdown(result, { date: "2026-12-28" });
  assert.match(md, /\| S1 \| Biding Fury Stance/);
  assert.match(md, /1 matched/);
});

test("MIG1a: every committed match points at a document that exists in N5e's packs", () => {
  const map = JSON.parse(fs.readFileSync(new URL("../module/migration/n5eb/map.json", import.meta.url), "utf8"));
  const ours = new Set(loadOurs().map(o => o.uuid));
  const entries = Object.entries(map.entries);
  assert.ok(entries.length > 1500);
  const missing = entries.filter(([, e]) => !ours.has(e.to));
  assert.deepEqual(missing, []);
  assert.ok(entries.every(([k, e]) => k.startsWith("Compendium.n5eb.") && (e.approved === (e.how === "exact" || e.how === "alias"))));
});
