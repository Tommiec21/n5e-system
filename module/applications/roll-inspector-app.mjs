/** ROLLINFO1 R1: the roll inspector window (loaded on first use; content from roll-inspector.mjs). */
import { sectionFor } from "./roll-inspector.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const G = () => globalThis.game;

export default class RollInspector extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["n5e", "n5e-roll-inspector"],
    window: { title: "N5E.Hud.RollInspector", icon: "fa-solid fa-magnifying-glass", resizable: true },
    position: { width: 420, height: "auto" }
  };

  static PARTS = { body: { template: "systems/n5e/templates/apps/roll-inspector.hbs", scrollable: [".ri-body"] } };

  /** Open for one or more chat message ids. */
  static open(ids) {
    const list = [...new Set(String(ids ?? "").split(",").map(s => s.trim()).filter(Boolean))];
    return new RollInspector({ id: `n5e-roll-inspector-${list.join("-")}`, messageIds: list }).render({ force: true });
  }

  /** @override */
  async _prepareContext() {
    const sections = [];
    for ( const id of this.options.messageIds ?? [] ) {
      const message = G().messages.get(id);
      const s = message ? await sectionFor(message) : null;
      if ( s ) sections.push({ ...s, isD20: s.kind === "d20", isDamage: s.kind === "damage" });
    }
    return { sections, empty: !sections.length };
  }
}

