/**
 * MIG1b "Import an N5eB world" window (docs/migration/MIG1B_SPEC.md). GM only, from Game Settings.
 * 1. Copy the export macro and run it in the N5eB world (it saves one file).
 * 2. Choose that file here: a preview lists what will be created, the characters with their class,
 *    subclass, clan and level (and whether each has a 4.0 version), and players missing from this world.
 * 3. Import: Foundry's own documents keep their ids; ids already here are skipped; missing players are
 *    created without passwords. Then characters convert to 4.0 and NPCs keep their numbers (MIG1c,
 *    migration/n5eb/convert.mjs). Finally the Conversion Notes journal (MIG1d, migration/n5eb/notes.mjs) is
 *    written or rewritten from every converted actor in the world.
 */
import { t as tr } from "../../i18n.mjs";
import { EXPORT_MACRO, validateBundle, previewBundle, importFoundryDocuments, FOUNDRY_COLLECTIONS } from "../../migration/n5eb/bundle.mjs";
import { convertActors } from "../../migration/n5eb/convert.mjs";
import { freshClassData, applyLevel } from "../../advancement/manager.mjs";
import { stepsForLevel, subclassSteps } from "../../advancement/steps.mjs";
import { notesPages, noteEntry, NOTES_NAME } from "../../migration/n5eb/notes.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const LABELS = { folders: "Folders", journal: "Journals", scenes: "Scenes", tables: "Roll tables", playlists: "Playlists",
  macros: "Macros", cards: "Card stacks", actors: "Actors", items: "World items" };

export default class N5ebImport extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "n5e-n5eb-import",
    classes: ["n5e", "n5e-n5eb-import"],
    window: { title: "N5E.Apps.N5ebImport.ImportAnN5eBWorld", icon: "fa-solid fa-file-import", resizable: true },
    position: { width: 640, height: "auto" },
    actions: { migCopyMacro: N5ebImport.#onCopyMacro, migImport: N5ebImport.#onImport, migClear: N5ebImport.#onClear }
  };

  static PARTS = { body: { template: "systems/n5e/templates/apps/n5eb-import.hbs", scrollable: [".mig-body"] } };

  static open() {
    if ( !game.user.isGM ) return ui.notifications.warn(tr("N5E.Apps.N5ebImport.OnlyTheGMCanImport", null, "Only the GM can import a world."));
    return (foundry.applications.instances.get("n5e-n5eb-import") ?? new N5ebImport()).render({ force: true });
  }

  constructor(options = {}) {
    super(options);
    this.bundle = null;
    this.fileName = "";
    this.errors = [];
    this.result = null;
    this.busy = false;
    this.createPlayers = true;
  }

  /** N5e 4.0 classes, subclasses and clans ({name, uuid}) the conversion picks from. */
  async #ours() {
    if ( this._ours ) return this._ours;
    const docs = async (pack, type) => {
      const p = game.packs.get(`n5e.${pack}`);
      if ( !p ) return [];
      const index = await p.getIndex({ fields: ["type"] });
      return index.filter(e => e.type === type).map(e => ({ name: e.name, uuid: e.uuid ?? `Compendium.n5e.${pack}.Item.${e._id}` }));
    };
    this._ours = { classes: await docs("classes", "class"), subclasses: await docs("classes", "subclass"), clans: await docs("clans", "clan") };
    return this._ours;
  }

  /** The MIG1a match table (N5eB compendium uuid → N5e uuid). */
  async #map() {
    if ( this._map ) return this._map;
    try { this._map = (await (await fetch("systems/n5e/module/migration/n5eb/map.json")).json()).entries ?? {}; }
    catch { this._map = {}; }
    return this._map;
  }

  /** @override */
  async _prepareContext() {
    const ctx = { macro: EXPORT_MACRO, fileName: this.fileName, errors: this.errors, busy: this.busy, result: null, preview: null, createPlayers: this.createPlayers };
    if ( this.bundle && !this.errors.length ) {
      const existing = Object.fromEntries([...FOUNDRY_COLLECTIONS, ["actors", "Actor"]].map(([key, cls]) => [key, new Set(game.collections.get(cls)?.keys() ?? [])]));
      const p = previewBundle(this.bundle, { users: game.users.contents.map(u => ({ _id: u.id, name: u.name, role: u.role })), existing, ours: await this.#ours(), map: await this.#map() });
      ctx.preview = {
        ...p,
        collections: p.collections.map(c => ({ ...c, label: LABELS[c.key], skip: c.total - c.fresh })),
        later: p.later.map(c => ({ ...c, label: LABELS[c.key] })),
        characters: p.characters.map(c => ({ ...c, ok: c.classOk && c.subclassOk && c.clanOk }))
      };
    }
    if ( this.result ) {
      ctx.result = {
        rows: FOUNDRY_COLLECTIONS.map(([key]) => ({ label: LABELS[key], created: this.result.created[key] ?? 0, skipped: this.result.skipped[key] ?? 0 })),
        createdPlayers: this.result.createdPlayers.join(", "), failed: this.result.failed,
        notes: this.result.notes ?? null,
        characters: this.result.actors?.characters ?? [], npcs: this.result.actors?.npcs.length ?? 0, actorsSkipped: this.result.actors?.skipped ?? 0
      };
    }
    return ctx;
  }

  /** @override: the file picker reads the export as soon as one is chosen. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    this.element.querySelector("input[name=migFile]")?.addEventListener("change", ev => this.#onFile(ev));
    this.element.querySelector("input[name=createPlayers]")?.addEventListener("change", ev => { this.createPlayers = ev.target.checked; });
  }

  async #onFile(event) {
    const file = event.target.files?.[0];
    if ( !file ) return;
    this.fileName = file.name;
    this.result = null;
    try {
      this.bundle = JSON.parse(await file.text());
      this.errors = validateBundle(this.bundle);
    } catch (error) {
      this.bundle = null;
      this.errors = [`The file couldn't be read: ${error.message}`];
    }
    return this.render();
  }

  static async #onCopyMacro() {
    await game.clipboard.copyPlainText(EXPORT_MACRO);
    ui.notifications.info(tr("N5E.Apps.N5ebImport.ExportMacroCopiedInThe", null, "Export macro copied. In the N5eB world, create a Script macro, paste it in and run it."));
  }

  static #onClear() {
    Object.assign(this, { bundle: null, fileName: "", errors: [], result: null });
    return this.render();
  }

  static async #onImport() {
    if ( !this.bundle || this.errors.length || this.busy ) return;
    this.busy = true;
    await this.render();
    const api = {
      users: () => game.users.contents.map(u => ({ _id: u.id, name: u.name, role: u.role })),
      createUsers: async data => (await foundry.utils.getDocumentClass("User").createDocuments(data)).map(u => ({ _id: u.id, name: u.name })),
      existing: cls => new Set(game.collections.get(cls)?.keys() ?? []),
      create: async (cls, docs) => (await foundry.utils.getDocumentClass(cls).createDocuments(docs, { keepId: true })).length,
      progress: (cls, done, total) => foundry.applications.ui?.SceneNavigation?.displayProgressBar?.({ label: tr("N5E.Apps.N5ebImport.ImportingOf", { cls, done, total }, "Importing {cls}: {done} of {total}"), pct: total ? Math.round(100 * done / total) : 100 })
    };
    try {
      this.result = await importFoundryDocuments(this.bundle, api, { createPlayers: this.createPlayers });
      // MIG1c: characters convert to 4.0; NPCs keep their numbers.
      const actorApi = {
        existing: () => new Set(game.actors.keys()),
        createActor: async data => foundry.utils.getDocumentClass("Actor").create(data, { keepId: true, n5eImport: true }),
        resolve: uuid => fromUuid(uuid),
        level: { freshClassData, stepsForLevel, subclassSteps, applyLevel },
        assignCharacter: (userId, actorId) => game.users.get(userId)?.update({ character: actorId }),
        progress: (done, total) => foundry.applications.ui?.SceneNavigation?.displayProgressBar?.({ label: tr("N5E.Apps.N5ebImport.ConvertingActorsOf", { done, total }, "Converting actors: {done} of {total}"), pct: total ? Math.round(100 * done / total) : 100 })
      };
      this.result.actors = await convertActors(this.bundle, actorApi, { ids: this.result.ids, ours: await this.#ours(), map: await this.#map() });
      this.result.failed.push(...this.result.actors.failed);
      // MIG1d: the Conversion Notes journal.
      this.result.notes = await writeConversionNotes(this.bundle);
      const made = Object.values(this.result.created).reduce((a, b) => a + b, 0) + this.result.actors.characters.length + this.result.actors.npcs.length;
      ui.notifications.info(tr("N5E.Apps.N5ebImport.ImportedDocumentsFrom", { made, title: this.bundle.world?.title ?? "the N5eB world" }, "Imported {made} documents from {title}."));
    } catch (error) {
      console.error("n5e | N5eB import", error);
      ui.notifications.error(tr("N5E.Apps.N5ebImport.TheImportStopped", { message: error.message }, "The import stopped: {message}"));
    } finally {
      this.busy = false;
      await this.render();
    }
  }
}

/**
 * MIG1d: write (or rewrite) the Conversion Notes journal from every converted actor in this world.
 * Everyone can read it; the GM page is GM only. Found again by flags.n5e.n5ebNotes (the N5eB world id);
 * its world-item list is kept on the journal so a later import without them still has it.
 */
export async function writeConversionNotes(bundle) {
  const worldId = bundle.world?.id ?? "n5eb";
  const ownerName = actor => {
    const id = Object.entries(actor.ownership ?? {}).find(([k, v]) => k !== "default" && v >= 3 && !game.users.get(k)?.isGM)?.[0];
    return id ? game.users.get(id)?.name ?? "" : "";
  };
  const converted = game.actors.filter(a => a.flags?.n5e?.n5ebImport);
  const entries = converted.map(a => noteEntry(a, ownerName(a)));
  let journal = game.journal.find(j => j.flags?.n5e?.n5ebNotes === worldId);
  const worldItems = bundle.items?.length ? bundle.items : journal?.flags?.n5e?.n5ebWorldItems ?? [];
  const pages = notesPages({ characters: entries.filter(e => !e.npc), npcs: entries.filter(e => e.npc), worldItems });
  const pageData = pages.map((p, i) => ({ name: p.name, type: "text", sort: (i + 1) * 100000, text: { format: 1, content: p.html },
    ownership: p.gm ? { default: 0 } : { default: -1 } }));
  const flags = { n5e: { n5ebNotes: worldId, n5ebWorldItems: worldItems.map(i => ({ name: i.name, type: i.type, system: { quantity: i.system?.quantity ?? null, type: i.system?.type ?? null } })) } };
  if ( journal ) {
    await journal.deleteEmbeddedDocuments("JournalEntryPage", journal.pages.map(p => p.id));
    await journal.update({ flags });
    await journal.createEmbeddedDocuments("JournalEntryPage", pageData);
  } else {
    journal = await foundry.utils.getDocumentClass("JournalEntry").create({ name: NOTES_NAME, ownership: { default: 2 }, pages: pageData, flags });
  }
  return { name: journal.name, pages: pageData.length, uuid: journal.uuid };
}

/** MIG1b: "Import an N5eB world" in the Game Settings sidebar (GM only). */
export function registerN5ebImport() {
  Hooks.on("renderSettings", (app, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if ( !game.user?.isGM || !root || root.querySelector(".n5e-n5eb-import-open") ) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "n5e-n5eb-import-open";
    button.innerHTML = `<i class="fa-solid fa-file-import"></i> Import an N5eB world`;
    button.addEventListener("click", () => N5ebImport.open());
    const place = root.querySelector("section.documentation, #settings-documentation, section") ?? root;
    place.append(button);
  });
}
