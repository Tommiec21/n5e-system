/**
 * MIG1b "Import an N5eB world" window (docs/migration/MIG1B_SPEC.md). GM only, from Game Settings.
 * 1. Copy the export macro and run it in the N5eB world (it saves one file).
 * 2. Choose that file here: a preview lists what will be created, the characters with their class,
 *    subclass, clan and level (and whether each has a 4.0 version), and players missing from this world.
 * 3. Import: Foundry's own documents keep their ids; ids already here are skipped; missing players are
 *    created without passwords. Characters and NPCs arrive in MIG1c, the Conversion Notes in MIG1d.
 */
import { EXPORT_MACRO, validateBundle, previewBundle, importFoundryDocuments, FOUNDRY_COLLECTIONS } from "../../migration/n5eb/bundle.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const LABELS = { folders: "Folders", journal: "Journals", scenes: "Scenes", tables: "Roll tables", playlists: "Playlists",
  macros: "Macros", cards: "Card stacks", actors: "Actors", items: "World items" };

export default class N5ebImport extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "n5e-n5eb-import",
    classes: ["n5e", "n5e-n5eb-import"],
    window: { title: "Import an N5eB world", icon: "fa-solid fa-file-import", resizable: true },
    position: { width: 640, height: "auto" },
    actions: { migCopyMacro: N5ebImport.#onCopyMacro, migImport: N5ebImport.#onImport, migClear: N5ebImport.#onClear }
  };

  static PARTS = { body: { template: "systems/n5e/templates/apps/n5eb-import.hbs", scrollable: [".mig-body"] } };

  static open() {
    if ( !game.user.isGM ) return ui.notifications.warn("Only the GM can import a world.");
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

  /** N5e 4.0 class, subclass and clan names (for the preview's "4.0 version?" marks). */
  async #ours() {
    const names = async (pack, type) => {
      const p = game.packs.get(`n5e.${pack}`);
      if ( !p ) return [];
      const index = await p.getIndex({ fields: ["type"] });
      return index.filter(e => e.type === type).map(e => e.name);
    };
    return { classes: await names("classes", "class"), subclasses: await names("classes", "subclass"), clans: await names("clans", "clan") };
  }

  /** @override */
  async _prepareContext() {
    const ctx = { macro: EXPORT_MACRO, fileName: this.fileName, errors: this.errors, busy: this.busy, result: null, preview: null, createPlayers: this.createPlayers };
    if ( this.bundle && !this.errors.length ) {
      const existing = Object.fromEntries(FOUNDRY_COLLECTIONS.map(([key, cls]) => [key, new Set(game.collections.get(cls)?.keys() ?? [])]));
      const p = previewBundle(this.bundle, { users: game.users.contents.map(u => ({ _id: u.id, name: u.name, role: u.role })), existing, ours: await this.#ours() });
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
        createdPlayers: this.result.createdPlayers.join(", "), failed: this.result.failed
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
    ui.notifications.info("Export macro copied. In the N5eB world, create a Script macro, paste it in and run it.");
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
      progress: (cls, done, total) => foundry.applications.ui?.SceneNavigation?.displayProgressBar?.({ label: `Importing ${cls}: ${done} of ${total}`, pct: total ? Math.round(100 * done / total) : 100 })
    };
    try {
      this.result = await importFoundryDocuments(this.bundle, api, { createPlayers: this.createPlayers });
      const made = Object.values(this.result.created).reduce((a, b) => a + b, 0);
      ui.notifications.info(`Imported ${made} documents from ${this.bundle.world?.title ?? "the N5eB world"}.`);
    } catch (error) {
      console.error("n5e | N5eB import", error);
      ui.notifications.error(`The import stopped: ${error.message}`);
    } finally {
      this.busy = false;
      await this.render();
    }
  }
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
