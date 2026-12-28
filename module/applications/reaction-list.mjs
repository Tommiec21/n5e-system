/**
 * REACT1b Yes list (COMBO1a; docs/REACT1_SPEC.md R2, King Q-R2). Opens when a target answers Yes to a
 * reaction prompt: every feature and jutsu the creature has, as the sheet's pills, by section, then rank,
 * then name (rules/reaction-list.mjs). Single click shows the full text; double click uses it (a jutsu opens
 * its cast window, a feature posts its use), the use is linked to the card and recorded on it, and its action
 * economy slot is marked used. Done returns to the attack or save; Nothing fits counts as No.
 */
import { t as tr } from "../i18n.mjs";
import { combatVM } from "../view-models/combat.mjs";
import { hudGroups } from "../view-models/token-hud.mjs";
import { reactionSections, economyToSpend, reactionStatus } from "../rules/reaction-list.mjs";
import { usedOf } from "../rules/reaction-prompts.mjs";
import { cardPromptText, recordReactionUse, setReactionSource, send } from "../workflow/reaction-prompts.mjs";
import { runPill } from "./token-hud.mjs";
import { designOf, themeClasses } from "../view-models/token-hud.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export default class ReactionList extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["n5e", "n5e-reaction-list"],
    window: { title: "N5E.Hud.Reaction", icon: "fa-solid fa-hand", resizable: true },
    position: { width: 520, height: 600 },
    actions: { rlDone: ReactionList.#onDone, rlNone: ReactionList.#onNone, rlUse: ReactionList.#onUseSelected }
  };

  static PARTS = { body: { template: "systems/n5e/templates/apps/reaction-list.hbs", scrollable: [".rl-sections"] } };

  /** One window per card and creature. */
  static open(message, actor) {
    const id = `n5e-react-${message.id}-${actor.id}`;
    const open = foundry.applications.instances.get(id);
    if ( open ) return open.render({ force: true });
    return new ReactionList({ id, message, actor, window: { title: tr("N5E.Hud.React", { actorName: actor.name }, "{actorName}: react") } }).render({ force: true });
  }

  constructor(options = {}) {
    super(options);
    this.messageId = options.message.id;
    this.actor = options.actor;
    this.selected = null;
  }

  get message() { return game.messages.get(this.messageId); }

  /** @override */
  async _prepareContext() {
    const message = this.message;
    const actor = this.actor;
    const groups = hudGroups(combatVM(actor), id => actor.items?.get?.(id)?.system?.category ?? "feat").groups;
    const sections = reactionSections(groups).map(s => ({ ...s, pills: s.pills.map(p => ({ ...p, selected: p.id && p.id === this.selected })) }));
    const all = sections.flatMap(s => s.pills);
    const pick = all.find(p => p.id === this.selected) ?? null;
    const used = usedOf(message?.flags?.n5e?.card?.react, actor.uuid);
    return {
      name: actor.name, prompt: message ? cardPromptText(message, 1) : [], status: reactionStatus(actor.flags?.n5e?.economy),
      reactionUsed: !!actor.flags?.n5e?.economy?.reaction, sections, pick, used, empty: !all.length
    };
  }

  /** @override: theme, and single click selects / double click uses. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    this.element.classList.add(...themeClasses(designOf(this.actor)));
    for ( const pill of this.element.querySelectorAll(".rl-sections .act-pill") ) {
      const main = pill.querySelector(".pill-main");
      main?.removeAttribute("data-action");
      pill.tabIndex = 0;
      if ( pill.dataset.itemId && pill.dataset.itemId === this.selected ) pill.classList.add("selected");
      pill.addEventListener("click", ev => { ev.preventDefault(); this.selected = pill.dataset.itemId ?? null; this.render(); });
      pill.addEventListener("dblclick", ev => { ev.preventDefault(); void this.#use(pill, ev); });
      pill.addEventListener("keydown", ev => { if ( ev.key === "Enter" ) { ev.preventDefault(); void this.#use(pill, ev); } });
    }
  }

  /** Use a pill: link its card, run it, record it, mark its economy slot. */
  async #use(pill, event) {
    const message = this.message;
    const actor = this.actor;
    const id = pill.dataset.itemId;
    const item = id ? actor.items.get(id) : null;
    if ( !message || !item ) return ui.notifications.info(tr("N5E.Hud.OnlyFeaturesAndJutsuCan", null, "Only features and jutsu can be used from this list."));
    const main = pill.querySelector(".pill-main");
    if ( main ) main.dataset.action = "useItem";
    const economy = economyToSpend({ economy: [...pill.classList].find(c => ["action", "bonus", "reaction", "other"].includes(c)) });
    setReactionSource(message.id, actor.uuid, actor.id);
    try {
      await runPill(actor, main ?? pill, event);
      await recordReactionUse(message, actor.uuid, { itemId: item.id, name: item.name, auto: !!item.flags?.n5e?.reaction?.enabled });
      if ( economy && actor.isOwner ) await actor.update({ [`flags.n5e.economy.${economy}`]: true });
    } catch (error) {
      ui.notifications.warn(error.message);
    }
    return this.render();
  }

  static async #onUseSelected(event) {
    const pill = this.element.querySelector(`.rl-sections .act-pill[data-item-id="${this.selected}"]`);
    if ( pill ) await this.#use(pill, event);
  }

  static async #onDone() {
    await send(this.message, this.actor.uuid, "done");
    return this.close();
  }

  static async #onNone() {
    await send(this.message, this.actor.uuid, "no");
    return this.close();
  }
}
