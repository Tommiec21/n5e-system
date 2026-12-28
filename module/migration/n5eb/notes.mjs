/**
 * MIG1d (docs/migration/MIG1D_SPEC.md): the Conversion Notes journal (King 2026-12-28). Pure: builds the
 * pages from what MIG1c recorded on the converted actors (flags.n5e.n5ebImport) and the export's world items.
 *
 *   One page per player, everyone can read it: "<Player> — What didn't translate". Per character: what it
 *   became in 4.0, what is still to do (missing class or clan, clan setup, open level-up picks), then the
 *   things that didn't translate by category. Each category heading is a @N5eBrowse link that opens the
 *   4.0 Compendium Browser on that category, so the player can pick replacements. Then "Original picks":
 *   the N5eB level-up record as readable lines by level.
 *   A GM page (GM only): characters with no player, NPCs and summons with their text features, world items.
 */
import { LEFTOVER_CATEGORIES, leftoverCategory } from "./actors.mjs";

/** Conversion Notes category → Compendium Browser tab (rules/browser.mjs TABS). */
export const CATEGORY_TABS = Object.freeze({ jutsu: "jutsu", feats: "features", items: "equipment", backgrounds: "character",
  classmods: "features", features: "features", thirdParty: "" });

export const NOTES_NAME = "Conversion Notes";

const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const list = v => (Array.isArray(v) ? v : []);

/** A browse link the enricher turns into a button: @N5eBrowse[jutsu]{Jutsu}. No tab: the browser's first tab. */
export const browseLink = (tab, label) => `@N5eBrowse[${tab || "any"}]{${label}}`;

/** "Jutsu (3)" style section with one bullet per thing; quantities shown when more than one. */
function categorySection(key, label, entries) {
  if ( !entries.length ) return "";
  const items = entries.map(e => `<li>${esc(e.name)}${e.quantity > 1 ? ` ×${e.quantity}` : ""}</li>`).join("");
  return `<h3>${browseLink(CATEGORY_TABS[key], `${label} (${entries.length})`)}</h3><ul>${items}</ul>`;
}

/** One character's block on its player's page. */
export function characterBlock(c) {
  const now = [c.to?.class ? `level ${c.level} ${esc(c.to.class)}` : `level ${c.level}, no class yet`, c.to?.subclass && esc(c.to.subclass),
    c.to?.clan ? esc(c.to.clan) : "no clan yet"].filter(Boolean).join(" · ");
  const was = [c.n5eb?.class && `${esc(c.n5eb.class)} ${c.level}`, c.n5eb?.subclass && esc(c.n5eb.subclass), c.n5eb?.clan && esc(c.n5eb.clan)].filter(Boolean).join(" · ");
  const todo = [];
  if ( list(c.missing).includes("class") ) todo.push(`No 4.0 version of ${esc(c.n5eb?.class || "the class")}: choose a class (${browseLink("character", "Classes & Origins")}) and level up to ${c.level}.`);
  if ( list(c.missing).includes("subclass") ) todo.push(`No 4.0 version of ${esc(c.n5eb?.subclass || "the subclass")}: choose a subclass in Level History.`);
  if ( list(c.missing).includes("clan") ) todo.push(`No 4.0 version of ${esc(c.n5eb?.clan || "the clan")}: choose a clan (${browseLink("character", "Classes & Origins")}).`);
  for ( const p of list(c.pending) ) todo.push(esc(p));
  const sections = LEFTOVER_CATEGORIES.map(([key, label]) => categorySection(key, label, list(c.leftovers?.[key]))).join("");
  const history = list(c.history);
  const picks = history.length
    ? `<ul>${history.map(h => `<li><strong>Level ${h.level || "–"}</strong> (${esc(h.source)}): ${esc(h.text)}</li>`).join("")}</ul>`
    : "<p>N5eB didn't record this character's level-up picks.</p>";
  return [
    `<h2>${esc(c.name)}</h2>`,
    `<p>Now in N5e 4.0: <strong>${now}</strong>.${was ? ` In N5eB: ${was}.` : ""}</p>`,
    todo.length ? `<h3>Still to do</h3><ul>${todo.map(t => `<li>${t}</li>`).join("")}</ul>` : "",
    sections || "<p>Everything this character had came over.</p>",
    `<h3>Original picks</h3>${picks}`
  ].join("");
}

/** World items by Conversion Notes category. */
export function worldItemSections(items) {
  const by = Object.fromEntries(LEFTOVER_CATEGORIES.map(([k]) => [k, []]));
  for ( const i of list(items) ) {
    const cat = leftoverCategory(i, { classOk: false, clanOk: false }) ?? (i.type === "race" || i.type === "class" || i.type === "subclass" ? "features" : "items");
    by[cat].push({ name: i.name, quantity: i.system?.quantity ?? null });
  }
  return LEFTOVER_CATEGORIES.map(([k, label]) => categorySection(k, label, by[k])).join("");
}

/**
 * The journal's pages.
 * @param {object} input
 * @param {{owner, name, level, n5eb, to, missing, pending, leftovers, history}[]} input.characters
 * @param {{name, features: string[]}[]} input.npcs
 * @param {object[]} input.worldItems   N5eB world items (bundle.items)
 * @returns {{name, gm: boolean, html: string}[]}  player pages A-Z, then the GM page
 */
export function notesPages({ characters = [], npcs = [], worldItems = [] } = {}) {
  const byOwner = new Map();
  const unowned = [];
  for ( const c of [...characters].sort((a, b) => a.name.localeCompare(b.name)) ) {
    if ( !c.owner ) { unowned.push(c); continue; }
    if ( !byOwner.has(c.owner) ) byOwner.set(c.owner, []);
    byOwner.get(c.owner).push(c);
  }
  const pages = [...byOwner.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([owner, chars]) => ({
    name: `${owner} — What didn't translate`, gm: false,
    html: `<h1>${esc(owner)} — What didn't translate</h1>`
      + "<p>Your character was rebuilt in N5e 4.0 with its class, subclass and clan features for its level. Click a category to open the 4.0 Compendium Browser and drag replacements onto your sheet.</p>"
      + chars.map(characterBlock).join("<hr>")
  }));
  const gm = ["<h1>GM — NPCs, summons and world items</h1>"];
  if ( unowned.length ) gm.push("<h2>Characters with no player</h2>", unowned.map(characterBlock).join("<hr>"));
  if ( npcs.length ) {
    gm.push(`<h2>NPCs and summons (${npcs.length})</h2>`, "<p>They kept their numbers. Their attacks and features came over as text features; rebuild them from the 4.0 compendium when you like.</p>");
    gm.push(`<ul>${[...npcs].sort((a, b) => a.name.localeCompare(b.name)).map(n => `<li><strong>${esc(n.name)}</strong>${list(n.features).length ? `: ${list(n.features).map(esc).join(", ")}` : ""}</li>`).join("")}</ul>`);
  }
  const world = worldItemSections(worldItems);
  if ( world ) gm.push(`<h2>World items (${list(worldItems).length})</h2>`, "<p>These were in the N5eB world's Items directory and weren't brought over.</p>", world);
  if ( gm.length > 1 ) pages.push({ name: "GM — NPCs, summons and world items", gm: true, html: gm.join("") });
  return pages;
}

/** The notes data of one converted actor (from its flags.n5e.n5ebImport and its 4.0 items). */
export function noteEntry(actor, ownerName) {
  const imp = actor.flags?.n5e?.n5ebImport ?? {};
  const items = actor.items?.contents ?? [...(actor.items ?? [])];
  const named = type => items.find(i => i.type === type)?.name ?? "";
  if ( actor.type !== "character" ) return { npc: true, name: actor.name, features: items.filter(i => i.flags?.n5e?.n5ebImport?.textFeature).map(i => i.name) };
  return { owner: ownerName ?? "", name: actor.name, level: imp.level ?? 1, n5eb: imp.n5eb ?? {}, to: { class: named("class"), subclass: named("subclass"), clan: named("clan") },
    missing: imp.missing ?? [], pending: imp.pendingChoices ?? [], leftovers: imp.leftovers ?? {}, history: imp.history ?? [] };
}
