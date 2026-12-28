import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { notesPages, characterBlock, worldItemSections, noteEntry, browseLink, CATEGORY_TABS } from "../module/migration/n5eb/notes.mjs";
import { characterPlan } from "../module/migration/n5eb/actors.mjs";
import { TABS } from "../module/rules/browser.mjs";
import { loadOurs } from "../tools/migration/n5eb-match.mjs";

const naruto = JSON.parse(fs.readFileSync(new URL("./data/n5eb/naruto-and-rules.json", import.meta.url), "utf8")).actor;
const all = loadOurs();
const pool = type => all.filter(o => o.type === type).map(o => ({ name: o.name, uuid: o.uuid }));
const plan = characterPlan(naruto, { ours: { classes: pool("class"), subclasses: pool("subclass"), clans: pool("clan") } });
const entry = (over = {}) => ({ owner: "Kaz", name: "Naruto Uzumaki", level: 3, n5eb: plan.n5eb, to: { class: "Ninjutsu Specialist", subclass: "", clan: "Uzumaki" },
  missing: [], pending: ["Uzumaki: clan setup (skills, affinity, branch and choices).", "Level 2: Molding"], leftovers: plan.leftovers,
  history: [{ level: 1, source: "Ninjutsu Specialist", text: "HP: maximum" }, { level: 2, source: "Ninjutsu Specialist", text: "Chose Moldings: Careful Ninjutsu" }], ...over });

const BROWSE = /@N5eBrowse\[([^\]]+)\](?:\{([^}]+)\})?/g;

test("MIG1d: a page per player, headed by who owned them, everyone can read; a GM-only page", () => {
  const pages = notesPages({ characters: [entry(), entry({ name: "Sakura", owner: "Amy" }), entry({ name: "Orphan", owner: "" })],
    npcs: [{ name: "Bandit", features: ["Slash", "Smoke Bomb"] }], worldItems: [{ name: "Kunai", type: "weapon", system: { quantity: 10 } }, { name: "Rasengan", type: "spell" }] });
  assert.deepEqual(pages.map(p => [p.name, p.gm]), [["Amy — What didn't translate", false], ["Kaz — What didn't translate", false], ["GM — NPCs, summons and world items", true]]);
  const kaz = pages[1].html;
  assert.match(kaz, /<h1>Kaz — What didn't translate<\/h1>/);
  assert.match(kaz, /<h2>Naruto Uzumaki<\/h2>/);
  assert.match(kaz, /Now in N5e 4\.0: <strong>level 3 Ninjutsu Specialist · Uzumaki<\/strong>\. In N5eB: Ninjutsu Specialist 3 · Uzumaki Clan\./);
  assert.match(kaz, /<h3>Still to do<\/h3><ul><li>Uzumaki: clan setup/);
  assert.match(kaz, /@N5eBrowse\[jutsu\]\{Jutsu \(\d+\)\}/);
  assert.match(kaz, /<li>Rasengan<\/li>/);
  assert.match(kaz, /@N5eBrowse\[character\]\{Backgrounds \(1\)\}<\/h3><ul><li>Student<\/li>/);
  assert.match(kaz, /<h3>Original picks<\/h3><ul><li><strong>Level 1<\/strong> \(Ninjutsu Specialist\): HP: maximum<\/li>/);
  const gm = pages[2].html;
  assert.match(gm, /Characters with no player.*Orphan/);
  assert.match(gm, /<strong>Bandit<\/strong>: Slash, Smoke Bomb/);
  assert.match(gm, /World items \(2\)/);
  assert.match(gm, /Items \(1\)\}<\/h3><ul><li>Kunai ×10<\/li>/);
  assert.match(gm, /Jutsu \(1\)\}<\/h3><ul><li>Rasengan<\/li>/);
});

test("MIG1d: what's missing points to the browser; no record and nothing left over say so; names are escaped", () => {
  const html = characterBlock(entry({ name: "<b>X</b>", to: { class: "", clan: "" }, missing: ["class", "clan"], n5eb: { class: "Puppet Master", clan: "Kato" },
    pending: [], leftovers: {}, history: [] }));
  assert.match(html, /<h2>&lt;b&gt;X&lt;\/b&gt;<\/h2>/);
  assert.match(html, /level 3, no class yet · no clan yet/);
  assert.match(html, /No 4\.0 version of Puppet Master: choose a class \(@N5eBrowse\[character\]\{Classes & Origins\}\) and level up to 3\./);
  assert.match(html, /No 4\.0 version of Kato: choose a clan/);
  assert.match(html, /Everything this character had came over\./);
  assert.match(html, /N5eB didn't record this character's level-up picks\./);
  assert.deepEqual(notesPages({}), [], "nothing converted: no pages");
});

test("MIG1d: every category opens a real Compendium Browser tab; the link is the enricher's syntax", () => {
  for ( const [cat, tab] of Object.entries(CATEGORY_TABS) ) assert.ok(tab === "" || TABS[tab], `${cat} → ${tab}`);
  const m = [...browseLink("jutsu", "Jutsu (3)").matchAll(BROWSE)][0];
  assert.deepEqual([m[1], m[2]], ["jutsu", "Jutsu (3)"]);
  assert.equal([...browseLink("", "Third party (2)").matchAll(BROWSE)][0][1], "any");
  assert.equal(worldItemSections([]), "");
});

test("MIG1d: a converted actor's notes come from what MIG1c recorded and the 4.0 items it now has", () => {
  const actor = { type: "character", name: "Naruto Uzumaki", flags: { n5e: { n5ebImport: { level: 3, n5eb: plan.n5eb, missing: [], pendingChoices: ["Level 2: Molding"], leftovers: plan.leftovers, history: [] } } },
    items: [{ type: "class", name: "Ninjutsu Specialist" }, { type: "clan", name: "Uzumaki" }, { type: "feat", name: "Molding" }] };
  const e = noteEntry(actor, "Kaz");
  assert.deepEqual([e.owner, e.level, e.to.class, e.to.clan, e.pending[0]], ["Kaz", 3, "Ninjutsu Specialist", "Uzumaki", "Level 2: Molding"]);
  const npc = noteEntry({ type: "npc", name: "Bandit", flags: { n5e: { n5ebImport: { npc: true } } },
    items: [{ name: "Slash", flags: { n5e: { n5ebImport: { textFeature: true } } } }, { name: "Own", flags: {} }] });
  assert.deepEqual(npc, { npc: true, name: "Bandit", features: ["Slash"] });
});
