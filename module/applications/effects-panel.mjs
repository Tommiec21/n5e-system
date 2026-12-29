/**
 * EFFP1 effects panel (COMBO1c). One small window for the controlled token (players: tokens they own; the GM:
 * any): Amps with the Amp limit, conditions with ranks, states, other effects and concentration; time left in
 * rounds, source, text on hover; × removes, + / − change a condition's ranks. Sits top-left by the scene
 * controls, can be dragged, remembers where it was left (client setting effectsPanelPosition). Opened from
 * the token HUD, the action HUD's band and a keybinding (A11Y1); follows the controlled token while open.
 */
import { effectsPanelVM } from "../rules/effects-panel.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const G = () => globalThis.game;

function savedPosition() {
  try { return G().settings.get("n5e", "effectsPanelPosition") || {}; } catch { return {}; }
}

export default class EffectsPanel extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "n5e-effects-panel",
    classes: ["n5e", "n5e-effects-panel"],
    window: { title: "Effects", icon: "fa-solid fa-wand-sparkles", resizable: true },
    position: { width: 300, height: "auto", top: 80, left: 110 },
    actions: { effRemove: EffectsPanel.#onRemove, effPlus: EffectsPanel.#onPlus, effMinus: EffectsPanel.#onMinus }
  };

  static PARTS = { body: { template: "systems/n5e/templates/apps/effects-panel.hbs", scrollable: [".eff-body"] } };

  static #instance = null;

  /** Open (or close, when open) the panel, on the controlled token or the given actor. */
  static toggle(actor = null) {
    const open = this.#instance?.rendered ? this.#instance : null;
    if ( open && (!actor || open.actor === actor) ) return open.close();
    return this.open(actor);
  }

  static open(actor = null) {
    this.#instance ??= new EffectsPanel();
    const inst = this.#instance;
    inst.actor = actor ?? inst.currentActor();
    return inst.render({ force: true, position: { ...savedPosition() } });
  }

  static get current() { return this.#instance?.rendered ? this.#instance : null; }

  actor = null;

  /** The controlled token's actor this user may change, else their character. */
  currentActor() {
    const token = globalThis.canvas?.tokens?.controlled?.find(t => t.actor?.isOwner);
    return token?.actor ?? G().user.character ?? null;
  }

  get title() { return this.actor ? `Effects: ${this.actor.name}` : "Effects"; }

  /** @override */
  async _prepareContext() {
    const actor = this.actor;
    if ( !actor ) return { empty: true, sections: [], name: "", noActor: true };
    const N5E = CONFIG.N5E ?? {};
    const conditionText = (key, ranks) => { try { return N5E.conditionText?.(key, ranks) ?? N5E.conditions?.[key]?.summary ?? ""; } catch { return ""; } };
    const sourceName = uuid => globalThis.fromUuidSync?.(uuid)?.name ?? "";
    let ampLimit = "none";
    try { ampLimit = G().settings.get("n5e", "ampLimit"); } catch { /* rules unavailable */ }
    const concentrating = (actor.system?.combat?.concentrating ?? []).map(id => actor.items.get(id)).filter(Boolean);
    return { ...effectsPanelVM(actor, { conditions: N5E.conditions, states: N5E.states, ampLimit, sourceName, conditionText, concentrating, isGM: G().user.isGM }), editable: actor.isOwner };
  }

  /** @override: remember where it was moved. */
  setPosition(position) {
    const out = super.setPosition(position);
    if ( this.rendered && position && ("left" in position || "top" in position) ) {
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(() => {
        const { left, top } = this.position;
        G().settings.set("n5e", "effectsPanelPosition", { left, top }).catch(() => null);
      }, 400);
    }
    return out;
  }

  #effect(target) { return this.actor?.effects.get(target.closest("[data-effect-id]")?.dataset.effectId); }

  static async #onRemove(event, target) {
    const e = this.#effect(target);
    if ( !e || !this.actor.isOwner ) return;
    if ( e.type === "condition" ) return this.actor.removeCondition(e.system.key, "all");
    const status = [...(e.statuses ?? [])][0];
    if ( status && e.type !== "amp" ) return this.actor.toggleStatusEffect(status, { active: false });
    return e.delete();
  }

  static async #onPlus(event, target) {
    const e = this.#effect(target);
    if ( e?.type === "condition" && this.actor.isOwner ) return this.actor.addCondition(e.system.key, 1);
  }

  static async #onMinus(event, target) {
    const e = this.#effect(target);
    if ( e?.type === "condition" && this.actor.isOwner ) return this.actor.removeCondition(e.system.key, 1);
  }
}

/** Called once from n5e.mjs: follow the controlled token; redraw on changes. */
export function registerEffectsPanel() {
  Hooks.on("controlToken", (token, controlled) => {
    const panel = EffectsPanel.current;
    if ( !panel || !controlled || !token.actor?.isOwner ) return;
    panel.actor = token.actor;
    panel.render();
  });
  const redraw = doc => {
    const panel = EffectsPanel.current;
    const owner = doc?.documentName === "Actor" ? doc : doc?.parent;
    if ( panel && owner && owner === panel.actor ) panel.render();
  };
  for ( const hook of ["updateActor", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "updateItem"] ) Hooks.on(hook, redraw);
  Hooks.on("updateWorldTime", () => EffectsPanel.current?.render());
  Hooks.on("updateCombat", () => EffectsPanel.current?.render());
}
