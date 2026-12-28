/**
 * QREF1 quick reference window (King 2026-12-24, docs/QREF1_SPEC.md). A small window per character:
 * every feature, jutsu, strike and usable item as its name and one plain line of what it does
 * (rules/quick-summary.mjs: the item's own Quick summary if written, else built from its automation).
 * Opens from the HUD (book button on its band) and from the character sheet (Quick Reference button).
 * Click a name to use it (the same path as the sheet and HUD); the book button opens the item, where
 * the Quick summary line is edited. Themed by the character's sheet design, in Dossier formatting.
 */
import { quickRefVM } from "../view-models/quick-ref.mjs";
import { designOf, themeClasses } from "../view-models/token-hud.mjs";
import { runPill } from "./token-hud.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export default class QuickReference extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["n5e", "n5e-quick-ref-window"],
    window: { title: "N5E.Hud.QuickReference", icon: "fa-solid fa-book-open", resizable: true },
    position: { width: 440, height: 620 },
    actions: { qrTab: QuickReference.#onTab, qrOpen: QuickReference.#onOpenItem, useItem: QuickReference.#onUse, useAction: QuickReference.#onUse }
  };

  static PARTS = { body: { template: "systems/n5e/templates/hud/quick-ref.hbs", scrollable: [".n5e-quick-ref"] } };

  /** Open (or bring forward) the window for an actor. */
  static open(actor) {
    if ( !actor ) return;
    const id = `n5e-quick-ref-${actor.id}`;
    const open = foundry.applications.instances.get(id);
    if ( open ) return open.render({ force: true });
    return new QuickReference({ id, actor }).render({ force: true });
  }

  constructor(options = {}) {
    super(options);
    this.actor = options.actor;
    this.tab = "all";
  }

  get title() { return `Quick Reference: ${this.actor?.name ?? ""}`; }

  /** @override */
  async _prepareContext() {
    return { ...quickRefVM(this.actor, { tab: this.tab }), editable: !!this.actor?.isOwner };
  }

  /** @override: the character's sheet-design classes, so its colours and fonts apply. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    this.element.classList.add(...themeClasses(designOf(this.actor)));
  }

  /** @override: re-render when the character or its items change. */
  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    if ( this.actor?.apps ) this.actor.apps[this.id] = this;
  }

  /** @override */
  _onClose(options) {
    super._onClose?.(options);
    if ( this.actor?.apps ) delete this.actor.apps[this.id];
  }

  static #onTab(event, target) {
    this.tab = target.dataset.tab;
    return this.render();
  }

  static #onOpenItem(event, target) {
    const id = target.closest("[data-item-id]")?.dataset.itemId;
    return this.actor.items.get(id)?.sheet?.render(true);
  }

  static async #onUse(event, target) {
    try { await runPill(this.actor, target, event); }
    catch (error) { console.error("n5e | quick reference", error); ui.notifications.warn(error.message); }
  }
}
