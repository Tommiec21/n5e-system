/**
 * WELCOME1 (King 2026-12-28): the "What's included" splash. Opens for each user on their first join after
 * every update (until they untick "Show again..."), and opens the guide journal beside it. The guide ships in
 * the system's "N5e 4.0 Guide" compendium; the active GM also keeps a world copy, refreshed on each update,
 * that every player can see. Also opened from the Game Settings sidebar ("N5e Guide").
 */
import { t as tr } from "../i18n.mjs";
import { guidePage } from "../guide/markdown.mjs";
import { changesSince, splashDue } from "../guide/whats-new.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const G = () => globalThis.game;
const PACK = "n5e.guide";
const ENTRY_ID = "n5eGuideWhatsInc";

const userSetting = (key, fallback) => { try { return G().settings.get("n5e", key) ?? fallback; } catch { return fallback; } };

/** The guide journal: the world copy when there is one this user can see, else the compendium's. */
export async function guideEntry() {
  const world = G().journal?.find(j => j.getFlag?.("n5e", "guide") && j.testUserPermission?.(G().user, "OBSERVER"));
  if ( world ) return world;
  return (await G().packs.get(PACK)?.getDocument(ENTRY_ID)) ?? null;
}

/** Open the guide journal, at a page when given. */
export async function openGuide(pageId = null) {
  const entry = await guideEntry();
  if ( !entry ) return globalThis.ui?.notifications?.warn(tr("N5E.Apps.Welcome.GuideMissing"));
  return entry.sheet.render(true, pageId ? { pageId } : {});
}

/** Active GM: make or refresh the world copy from the compendium when the system version changed. */
export async function syncWorldGuide() {
  const g = G();
  if ( !g.user?.isGM || (g.users?.activeGM && g.users.activeGM !== g.user) ) return;
  const source = await g.packs.get(PACK)?.getDocument(ENTRY_ID);
  if ( !source ) return;
  const version = g.system.version;
  const data = source.toObject();
  delete data._id;
  data.ownership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER };
  data.flags = { ...(data.flags ?? {}), n5e: { ...(data.flags?.n5e ?? {}), guide: true, guideVersion: version } };
  const existing = g.journal.find(j => j.getFlag("n5e", "guide"));
  if ( !existing ) return globalThis.JournalEntry.create(data);
  if ( existing.getFlag("n5e", "guideVersion") === version ) return;
  await existing.deleteEmbeddedDocuments("JournalEntryPage", existing.pages.map(p => p.id));
  await existing.createEmbeddedDocuments("JournalEntryPage", data.pages.map(p => { const page = { ...p }; delete page._id; return page; }));
  return existing.update({ name: data.name, "flags.n5e.guideVersion": version });
}

export default class WelcomeSplash extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "n5e-welcome",
    classes: ["n5e", "n5e-welcome"],
    window: { title: "N5E.Apps.Welcome.WindowTitle", icon: "fa-solid fa-scroll", resizable: true },
    position: { width: 560, height: 680 },
    actions: { openGuide: WelcomeSplash.#onOpen, openPage: WelcomeSplash.#onPage, report: WelcomeSplash.#onReport, dismiss: WelcomeSplash.#onDismiss }
  };

  static PARTS = { body: { template: "systems/n5e/templates/apps/welcome.hbs", scrollable: [".welcome-body"] } };

  /** Open the splash and the guide beside it. */
  static async show() {
    const app = new WelcomeSplash();
    await app.render({ force: true });
    await openGuide();
    return app;
  }

  /** @override */
  async _prepareContext() {
    const g = G();
    const version = g.system.version;
    const entry = await guideEntry();
    const pages = (entry?.pages?.contents ?? [...(entry?.pages ?? [])]).sort((a, b) => a.sort - b.sort);
    const welcome = pages[0]?.text?.content ?? "";
    const intro = welcome.match(/<p>(.*?)<\/p>/)?.[1] ?? "";
    let changes = [];
    try {
      const text = await (await fetch(`systems/n5e/CHANGELOG.md`)).text();
      changes = changesSince(text, userSetting("guideLastSeen", ""), 10).map(c => ({ ...c, html: guidePage(c.body).html }));
    } catch { /* no changelog */ }
    return {
      version, intro,
      pages: pages.map(p => ({ id: p.id, name: p.name })),
      changes, firstTime: !userSetting("guideLastSeen", ""),
      // Ticked unless this user chose to see it on every join.
      hideUntilNext: !userSetting("guideShowEvery", false)
    };
  }

  /** @override: remember what this user has seen. */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const set = (key, value) => G().settings.set("n5e", key, value).catch(() => null);
    set("guideLastSeen", context.version);
    if ( context.hideUntilNext ) set("guideHiddenFor", context.version);
    this.element.querySelector("input[name=hideUntilNext]")?.addEventListener("change", ev => {
      const hide = ev.currentTarget.checked;
      set("guideShowEvery", !hide);
      set("guideHiddenFor", hide ? context.version : "");
    });
  }

  static #onOpen() { return openGuide(); }
  static #onPage(event, target) { return openGuide(target.dataset.pageId); }
  static async #onReport() { return (await import("./report-form.mjs")).default.open("Welcome splash"); }
  static #onDismiss() { return this.close(); }
}

/** Called once from n5e.mjs (init): settings, the sidebar button and the splash on ready. */
export function registerWelcome() {
  for ( const key of ["guideLastSeen", "guideHiddenFor"] )
    G().settings.register("n5e", key, { scope: "user", config: false, type: String, default: "" });
  G().settings.register("n5e", "guideShowEvery", { scope: "user", config: false, type: Boolean, default: false });
  Hooks.on("renderSettings", (app, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if ( !root || root.querySelector(".n5e-guide-open") ) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "n5e-guide-open";
    button.innerHTML = `<i class="fa-solid fa-scroll" aria-hidden="true"></i> ${tr("N5E.Apps.Welcome.GuideButton")}`;
    button.addEventListener("click", () => WelcomeSplash.show());
    const place = root.querySelector("section.documentation, #settings-documentation, section") ?? root;
    place.append(button);
  });
  Hooks.once("ready", async () => {
    if ( !G().system?.version ) return;
    try { await syncWorldGuide(); } catch (error) { console.error("n5e | guide world copy", error); }
    if ( splashDue(G().system.version, userSetting("guideHiddenFor", "")) ) WelcomeSplash.show();
  });
}
