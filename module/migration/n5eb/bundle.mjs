/**
 * MIG1b (docs/migration/MIG1B_SPEC.md): the N5eB export bundle. Pure functions shared by the Import
 * window (applications/migration/n5eb-import.mjs) and Node tests.
 *
 * Flow: the GM runs EXPORT_MACRO in their N5eB world (it saves one JSON file and changes nothing),
 * then opens "Import an N5eB world" in a new N5e world. The import keeps every document's id, so links
 * between documents and scene tokens keep working, skips ids that already exist (re-import is safe),
 * maps owners to the new world's users by name and creates missing players without passwords.
 * MIG1b brings over Foundry's own documents; characters and NPCs come in MIG1c, the Conversion Notes in MIG1d.
 */
import { matchKeys } from "./names.mjs";

export const BUNDLE_FORMAT = "n5eb-export";
export const BUNDLE_VERSION = 1;

/** Foundry documents MIG1b creates, in creation order: [bundle key, document class name]. */
export const FOUNDRY_COLLECTIONS = Object.freeze([
  ["folders", "Folder"], ["journal", "JournalEntry"], ["scenes", "Scene"], ["tables", "RollTable"],
  ["playlists", "Playlist"], ["macros", "Macro"], ["cards", "Cards"]
]);
/** Converted in later batches (listed in the preview, not created yet). */
export const LATER_COLLECTIONS = Object.freeze([["actors", "Actor"], ["items", "Item"]]);

/** Pasted into the N5eB world as a Script macro (shown in the Import window with a Copy button). */
export const EXPORT_MACRO = `// N5e Export (MIG1b): saves this N5eB world to one file for "Import an N5eB world" in N5e. Changes nothing here.
(async () => {
  if ( !game.user.isGM ) return ui.notifications.warn("Only the GM can export the world.");
  const pick = collection => collection.contents.map(d => d.toObject());
  const bundle = {
    format: "${BUNDLE_FORMAT}", version: ${BUNDLE_VERSION},
    system: game.system.id, systemVersion: game.system.version, foundry: game.version,
    world: { id: game.world.id, title: game.world.title }, exported: new Date().toISOString(),
    users: game.users.contents.map(u => ({ _id: u.id, name: u.name, role: u.role, character: u.character?.id ?? null,
      color: u.color?.css ?? String(u.color ?? ""), avatar: u.avatar })),
    folders: pick(game.folders), actors: pick(game.actors), items: pick(game.items), journal: pick(game.journal),
    scenes: pick(game.scenes), tables: pick(game.tables), playlists: pick(game.playlists), macros: pick(game.macros),
    cards: pick(game.cards)
  };
  const save = foundry.utils.saveDataToFile ?? globalThis.saveDataToFile;
  const name = (game.world.id || "world").replace(/[^a-z0-9-]+/gi, "-");
  save(JSON.stringify(bundle), "application/json", \`\${name}-n5eb-export.json\`);
  const counts = ["actors", "items", "journal", "scenes", "tables", "playlists", "macros", "cards", "folders"]
    .map(k => \`\${bundle[k].length} \${k}\`).join(", ");
  ui.notifications.info(\`Exported \${counts}.\`, { permanent: true });
})();
`;

const GM_ROLE = 4;
const OWNER = 3;
const list = v => (Array.isArray(v) ? v : []);

/** Problems that stop an import: [] when the file is a usable N5eB export. */
export function validateBundle(bundle) {
  if ( !bundle || typeof bundle !== "object" ) return ["The file isn't an export file."];
  const errors = [];
  if ( bundle.format !== BUNDLE_FORMAT ) errors.push("The file isn't an N5eB export (made by the N5e Export macro).");
  else if ( Number(bundle.version) > BUNDLE_VERSION ) errors.push(`The export is version ${bundle.version}; this N5e reads version ${BUNDLE_VERSION}. Update N5e.`);
  if ( bundle.system && bundle.system !== "n5eb" ) errors.push(`The export came from the "${bundle.system}" system, not N5eB.`);
  for ( const [key] of [...FOUNDRY_COLLECTIONS, ...LATER_COLLECTIONS] ) if ( bundle[key] !== undefined && !Array.isArray(bundle[key]) ) errors.push(`"${key}" isn't a list.`);
  return errors;
}

/** Old user id → new user id, by name (case-insensitive); missing players listed. */
export function mapUsers(oldUsers, newUsers) {
  const byName = new Map(list(newUsers).map(u => [String(u.name).trim().toLowerCase(), u._id ?? u.id]));
  const ids = {};
  const missing = [];
  for ( const u of list(oldUsers) ) {
    const id = byName.get(String(u.name).trim().toLowerCase());
    if ( id ) ids[u._id] = id;
    else if ( u.role < GM_ROLE ) missing.push(u);
  }
  return { ids, missing };
}

/** An ownership map with old user ids swapped for new ones (unknown users dropped, "default" kept). */
export function remapOwnership(ownership, ids) {
  const out = {};
  for ( const [k, v] of Object.entries(ownership ?? {}) ) {
    if ( k === "default" ) out.default = v;
    else if ( ids[k] ) out[ids[k]] = v;
  }
  return out;
}

/** The user who owns an actor (owner level, not a GM), by name. */
export function ownerOf(actor, users) {
  const byId = new Map(list(users).map(u => [u._id, u]));
  const owner = Object.entries(actor.ownership ?? {}).filter(([k, v]) => k !== "default" && v >= OWNER)
    .map(([k]) => byId.get(k)).find(u => u && u.role < GM_ROLE);
  return owner?.name ?? "";
}

/** A character's N5eB class, subclass, clan and level, and whether each has a 4.0 version. */
export function characterSummary(actor, users, ours = {}) {
  const items = list(actor.items);
  const named = type => items.filter(i => i.type === type).map(i => i.name);
  const has = (names, pool) => names.length > 0 && names.every(n => matchKeys(n).some(k => pool.has(k)));
  const keys = names => new Set(list(names).flatMap(n => matchKeys(n)));
  const classes = named("class"), subclasses = named("subclass"), clans = named("race");
  const level = items.filter(i => i.type === "class").reduce((n, i) => n + (Number(i.system?.levels) || 0), 0);
  return {
    id: actor._id, name: actor.name, type: actor.type, owner: ownerOf(actor, users), level,
    class: classes.join(", "), subclass: subclasses.join(", "), clan: clans.join(", "),
    classOk: has(classes, keys(ours.classes)), subclassOk: !subclasses.length || has(subclasses, keys(ours.subclasses)),
    clanOk: has(clans, keys(ours.clans))
  };
}

/** Everything the Import window shows before importing. */
export function previewBundle(bundle, { users = [], existing = {}, ours = {} } = {}) {
  const count = key => list(bundle[key]).length;
  const fresh = key => list(bundle[key]).filter(d => !existing[key]?.has(d._id)).length;
  const { missing } = mapUsers(bundle.users, users);
  const actors = list(bundle.actors);
  return {
    world: bundle.world?.title ?? bundle.world?.id ?? "",
    from: `${bundle.system ?? "n5eb"} ${bundle.systemVersion ?? ""}`.trim(),
    exported: String(bundle.exported ?? "").slice(0, 10),
    collections: FOUNDRY_COLLECTIONS.map(([key, cls]) => ({ key, cls, total: count(key), fresh: fresh(key) })),
    later: LATER_COLLECTIONS.map(([key, cls]) => ({ key, cls, total: count(key) })),
    characters: actors.filter(a => a.type === "character").map(a => characterSummary(a, bundle.users, ours)),
    npcs: actors.filter(a => a.type !== "character").length,
    missingPlayers: missing.map(u => u.name)
  };
}

/** Folders grouped by depth, parents first (Foundry needs a parent folder to exist before its children). */
export function folderLevels(folders) {
  const byId = new Map(list(folders).map(f => [f._id, f]));
  const depth = f => { let d = 0, p = f.folder; while ( p && byId.has(p) && d < 10 ) { d++; p = byId.get(p).folder; } return d; };
  const levels = [];
  for ( const f of list(folders) ) (levels[depth(f)] ??= []).push(f);
  return levels.filter(Boolean);
}

const DND5E_MACRO = /\b(dnd5e|MidiQOL|midi-qol|DAE|ActiveAuras|babonus|game\.n5eb|CONFIG\.DND5E)\b/;
const MACRO_NOTE = "// Imported from N5eB (MIG1b). It may rely on dnd5e or Midi-QOL, which N5e doesn't have.\n";
// N5eB journal page subtypes (dnd5e's class, subclass, rule, spells, map pages) become text pages.
const PAGE_TYPES = new Set(["text", "image", "pdf", "video"]);

/** One page as a type N5e has: system pages keep their text as a text page. */
function convertPage(page) {
  if ( PAGE_TYPES.has(page.type) ) return page;
  const sys = page.system ?? {};
  const body = [sys.description?.value, sys.tooltip, sys.content, page.text?.content].filter(Boolean).join("\n");
  const rest = { ...page };
  delete rest.system;
  return { ...rest, type: "text", text: { format: 1, content: body || page.text?.content || "" },
    flags: { ...page.flags, n5e: { ...page.flags?.n5e, n5ebPageType: page.type } } };
}

/** A copy of one document ready to create in the N5e world (owners remapped, N5eB-only shapes converted). */
export function prepareDocument(key, doc, ids) {
  const out = foundryClone(doc);
  if ( out.ownership ) out.ownership = remapOwnership(out.ownership, ids);
  out.flags = { ...out.flags, n5e: { ...out.flags?.n5e, n5ebImport: { id: doc._id, collection: key } } };
  if ( key === "folders" && out.type === "Compendium" ) return null;
  if ( key === "journal" ) out.pages = list(out.pages).map(p => ({ ...convertPage(p), ownership: remapOwnership(p.ownership, ids) }));
  if ( key === "macros" && out.type === "script" && DND5E_MACRO.test(out.command ?? "") ) {
    out.command = MACRO_NOTE + out.command;
    out.flags.n5e.n5ebImport.dnd5e = true;
  }
  if ( key === "tables" ) out.results = list(out.results).map(r => (String(r.documentUuid ?? "").startsWith("Compendium.n5eb.")
    ? { ...r, type: "text", documentUuid: null, description: r.description || r.name || "" } : r));
  if ( key === "scenes" ) {
    // Token deltas hold N5eB actor data; MIG1c rebuilds the actors, so tokens keep only their own look.
    out.tokens = list(out.tokens).map(t => ({ ...t, delta: { _id: t.delta?._id ?? t._id, name: t.delta?.name ?? null, img: t.delta?.img ?? null } }));
  }
  if ( key === "playlists" || key === "cards" ) for ( const child of [...list(out.sounds), ...list(out.cards)] ) if ( child.ownership ) child.ownership = remapOwnership(child.ownership, ids);
  return out;
}

function foundryClone(doc) {
  return JSON.parse(JSON.stringify(doc));
}

/**
 * Import Foundry's own documents. `api` does the Foundry work so this runs in tests:
 *   api.users()                          → [{_id, name, role}] in the N5e world
 *   api.createUsers(data[])              → created users [{_id, name}]
 *   api.existing(cls)                    → Set of ids already in the world
 *   api.create(cls, docs[])              → created count (documents created with keepId)
 *   api.progress?(label, done, total)
 * Returns { created: {key: n}, skipped: {key: n}, createdPlayers: [names], failed: [{key, name, error}] }.
 */
export async function importFoundryDocuments(bundle, api, { createPlayers = true, chunk = 100 } = {}) {
  const result = { created: {}, skipped: {}, createdPlayers: [], failed: [] };
  const first = mapUsers(bundle.users, await api.users());
  let ids = first.ids;
  const missing = first.missing;
  if ( createPlayers && missing.length ) {
    const made = await api.createUsers(missing.map(u => ({ name: u.name, role: Math.min(u.role, GM_ROLE - 1), color: u.color || undefined, avatar: u.avatar || undefined })));
    result.createdPlayers = made.map(u => u.name);
    ({ ids } = mapUsers(bundle.users, await api.users()));
  }
  for ( const [key, cls] of FOUNDRY_COLLECTIONS ) {
    const existing = await api.existing(cls);
    const docs = list(bundle[key]);
    const todo = docs.filter(d => !existing.has(d._id)).map(d => prepareDocument(key, d, ids)).filter(Boolean);
    result.skipped[key] = docs.length - todo.length;
    result.created[key] = 0;
    // Folders one depth level at a time (parents first); everything in chunks.
    const batches = [];
    for ( const group of key === "folders" ? folderLevels(todo) : [todo] ) for ( let i = 0; i < group.length; i += chunk ) batches.push(group.slice(i, i + chunk));
    let done = 0;
    for ( const part of batches ) {
      try { result.created[key] += await api.create(cls, part); }
      catch {
        // A batch refused: retry one by one so one bad document doesn't stop the rest.
        for ( const d of part ) {
          try { result.created[key] += await api.create(cls, [d]); }
          catch (e) { result.failed.push({ key, name: d.name, error: e.message ?? String(e) }); }
        }
      }
      done += part.length;
      api.progress?.(cls, done, todo.length);
    }
  }
  return result;
}
