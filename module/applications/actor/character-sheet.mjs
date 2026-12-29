/**
 * N5e character sheet (Phase 2).
 * Structure follows dnd5e v5's ApplicationV2 sheets (one part per tab, edit/play mode, context menus);
 * statistic breakdowns, action glyphs and rule chips follow PF2e. All data comes from view models in
 * module/view-models/character.mjs.
 *
 * How the sheet works (ApplicationV2):
 *   PARTS     one Handlebars template per region (header, tabs, rail, each tab). Foundry can re-render
 *             a single part (the Jutsu search re-renders only "jutsu").
 *   _preparePartContext  builds each part's `vm` from the view-model functions; templates print it.
 *   actions   data-action="name" on any element calls the matching static #onName handler below,
 *             with `this` = the sheet. This is how every button and clickable label works.
 *   form      inputs named like "system.hp.value" save to the actor on change (submitOnChange).
 *             Inputs with data-item-field save to the owned item instead (see _onRender).
 *   _onRender listeners that actions can't express (search typing, right click, select changes).
 *
 * Adding a button: put data-action="myThing" on it in a template, add `myThing: CharacterSheet.#onMyThing`
 * to DEFAULT_OPTIONS.actions, and write `static async #onMyThing(event, target)`. Keep the rules in a
 * workflow or rules module and call it from the handler.
 * The NPC sheet (npc-sheet.mjs) extends this class, so new tabs and actions appear there too
 * unless it removes them.
 */
import { fullName } from "../../rules/jutsu-names.mjs";
import { identifyContextOptions } from "../../workflow/identify.mjs";
import { t as tr } from "../../i18n.mjs";
import { scrollContextOptions } from "../../workflow/scrolls.mjs";
import { wandContextOptions } from "../../workflow/wands.mjs";
import {
  headerVM, railVM, mainVM, jutsuVM, inventoryVM, featuresVM, effectsVM, biographyVM, setManualMastery
} from "../../view-models/character.mjs";
import { combatVM } from "../../view-models/combat.mjs";
import { buildRows, coerceListInputs, collapseDuplicates } from "../schema-form.mjs";
import { postItemCard, postActionCard } from "../../chat/card.mjs";
import LevelUpDialog from "../level-up.mjs";
import { rollD20, rollInitiative } from "../../dice/roll.mjs";
import { stepAmmo } from "../../workflow/ammo.mjs";
import { castJutsu } from "../../workflow/cast.mjs";
import { attackWithWeapon, unjamWeapon } from "../../workflow/attack.mjs";
import { useFeature } from "../../workflow/use-feature.mjs";
import { rollDeathSave } from "../../workflow/apply-damage.mjs";
import { restDialog } from "../../workflow/rest.mjs";
import { tryEndCondition } from "../../workflow/conditions.mjs";
import { changeFury, openNextGate, closeGates, placeMarks } from "../../workflow/trackers.mjs";
import { revertLevel, removeClass, freshClassData } from "../../advancement/manager.mjs";
import { ROLL_GROUPS, sheetRollMode } from "../../dice/advantaged.mjs";
import { ruleToggles } from "../../rules/elements.mjs";
import { addBackground } from "../../workflow/background.mjs";
import { addClan } from "../../workflow/clan.mjs";
import { conditionCardsFor, visibleRegistry } from "../../rules/condition-cards.mjs";
import { rule } from "../../rules-settings.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

const T = name => `systems/n5e/templates/actor/character/${name}.hbs`;

/** Partials used inside the character templates. */
// Loaded at init (n5e.mjs) so they can be used as {{> "systems/n5e/templates/parts/..."}}.
export const CHARACTER_TEMPLATE_PATHS = [
  "systems/n5e/templates/parts/field-rows.hbs",
  "systems/n5e/templates/parts/chips.hbs",
  "systems/n5e/templates/parts/item-controls.hbs",
  "systems/n5e/templates/parts/action-pill.hbs",
  "systems/n5e/templates/parts/mastery-boxes.hbs",
  "systems/n5e/templates/apps/level-up.hbs"
];

export default class CharacterSheet extends HandlebarsApplicationMixin(ActorSheetV2) {

  static DEFAULT_OPTIONS = {
    // "n5e-v2" scopes every sheet style in styles/sheet.css.
    classes: ["n5e", "sheet", "actor", "character", "n5e-v2"],
    position: { width: 900, height: 1000 },
    window: { resizable: true },
    form: { submitOnChange: true },
    // data-action name → handler. Grouped roughly as: navigation, items, rolls, combat trackers,
    // level-up, toggles, small setters. Every handler is defined in the Actions section below.
    actions: {
      n5eTab: CharacterSheet.#onTab,
      applyConditionCard: CharacterSheet.#onApplyConditionCard,
      activateAmp: CharacterSheet.#onActivateAmp,
      endAmp: CharacterSheet.#onEndAmp,
      changeAmpChoice: CharacterSheet.#onChangeAmpChoice,
      ampButton: CharacterSheet.#onAmpButton,
      giveRyo: CharacterSheet.#onGiveRyo,
      craft: CharacterSheet.#onCraft,
      toggleMode: CharacterSheet.#onToggleMode,
      setRollMode: CharacterSheet.#onSetRollMode,
      toggleRule: CharacterSheet.#onToggleRule,
      editImage: CharacterSheet.#onEditImage,
      editItem: CharacterSheet.#onEditItem,
      deleteItem: CharacterSheet.#onDeleteItem,
      useItem: CharacterSheet.#onUseItem,
      openBrowser: CharacterSheet.#onOpenBrowser,
      useAction: CharacterSheet.#onUseAction,
      roll: CharacterSheet.#onRoll,
      rollInit: CharacterSheet.#onRollInit,
      deathSave: CharacterSheet.#onDeathSave,
      rest: CharacterSheet.#onRest,
      quickRef: CharacterSheet.#onQuickRef,
      report: CharacterSheet.#onReport,
      // TRADE1: trade with another player's creature.
      trade: CharacterSheet.#onTrade,
      tryEndCondition: CharacterSheet.#onTryEndCondition,
      changeFury: CharacterSheet.#onChangeFury,
      openGate: CharacterSheet.#onOpenGate,
      closeGates: CharacterSheet.#onCloseGates,
      placeMark: CharacterSheet.#onPlaceMark,
      levelUp: CharacterSheet.#onLevelUp,
      startingScores: CharacterSheet.#onStartingScores,
      pickOrigin: CharacterSheet.#onPickOrigin,
      levelDown: CharacterSheet.#onLevelDown,
      levelHistory: CharacterSheet.#onLevelHistory,
      toggleConcentration: CharacterSheet.#onToggleConcentration,
      toggleColorKey: CharacterSheet.#onToggleColorKey,
      toggleCombo: CharacterSheet.#onToggleCombo,
      resetChain: CharacterSheet.#onResetChain,
      toggleEconomy: CharacterSheet.#onToggleEconomy,
      toggleEquip: CharacterSheet.#onToggleEquip,
      togglePin: CharacterSheet.#onTogglePin,
      manualMastery: CharacterSheet.#onManualMastery,
      jutsuDetails: CharacterSheet.#onJutsuDetails,
      toggleExpand: CharacterSheet.#onToggleExpand,
      castRank: CharacterSheet.#onCastRank,
      jutsuFilter: CharacterSheet.#onJutsuFilter,
      jutsuView: CharacterSheet.#onJutsuView,
      ammoDown: CharacterSheet.#onAmmoDown,
      setCharge: CharacterSheet.#onSetCharge,
      setWillOfFire: CharacterSheet.#onSetWillOfFire,
      setChain: CharacterSheet.#onSetChain,
      changeRanks: CharacterSheet.#onChangeRanks,
      toggleEffect: CharacterSheet.#onToggleEffect,
      deleteEffect: CharacterSheet.#onDeleteEffect,
      editEffect: CharacterSheet.#onEditEffect,
      enterStance: CharacterSheet.#onEnterStance,
      setPool: CharacterSheet.#onSetPool,
      setUses: CharacterSheet.#onSetUses
    }
  };

  // scrollable: [""] keeps each part's scroll position across re-renders.
  static PARTS = {
    header: { template: T("header") },
    tabs: { template: T("tabs") },
    rail: { template: T("rail"), scrollable: [""] },
    main: { template: T("main"), scrollable: [""] },
    combat: { template: T("combat"), scrollable: [""] },
    jutsu: { template: T("jutsu"), scrollable: [".n5e-jutsu-list"] },
    inventory: { template: T("inventory"), scrollable: [""] },
    features: { template: T("features"), scrollable: [""] },
    effects: { template: T("effects"), scrollable: [""] },
    biography: { template: T("biography"), scrollable: [""] }
  };

  static TABS = {
    primary: {
      tabs: [
        // Icons are shown by the sheet designs (SHEETS1) that use icon tabs.
        { id: "main", label: "N5E.Sheet.Tabs.main", icon: "fa-solid fa-id-card" },
        { id: "combat", label: "N5E.Sheet.Tabs.combat", icon: "fa-solid fa-hand-fist" },
        { id: "jutsu", label: "N5E.Sheet.Tabs.jutsu", icon: "fa-solid fa-scroll" },
        { id: "inventory", label: "N5E.Sheet.Tabs.inventory", icon: "fa-solid fa-suitcase" },
        { id: "features", label: "N5E.Sheet.Tabs.features", icon: "fa-solid fa-list" },
        { id: "effects", label: "N5E.Sheet.Tabs.effects", icon: "fa-solid fa-bolt" },
        { id: "biography", label: "N5E.Sheet.Tabs.biography", icon: "fa-solid fa-feather" }
      ],
      initial: "main"
    }
  };

  /** Parts that are tabs (the rest are always shown). */
  static TAB_PARTS = new Set(["main", "combat", "jutsu", "inventory", "features", "effects", "biography"]);

  /* -------------------------------------------- */
  /*  Sheet UI state (not stored on the actor)    */
  /* -------------------------------------------- */

  /** Edit mode (pencil toggle, as in dnd5e v5). */
  #editMode = false;

  /** Jutsu tab state. */
  #jutsu = { discipline: "", search: "", expanded: new Set(), castRank: {}, refocus: false,
    // King 2026-11-16: rows or pills, remembered per user.
    view: globalThis.game?.user?.getFlag?.("n5e", "jutsuView") === "pills" ? "pills" : "rows" };

  get editMode() {
    return this.#editMode && this.isEditable;
  }

  /* -------------------------------------------- */
  /*  Context                                     */
  /* -------------------------------------------- */

  /** @override  Context shared by every part (edit mode, permissions, the tab list). */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.actor = this.actor;
    context.editMode = this.editMode;
    context.editable = this.isEditable;
    context.isNPC = ["npc", "hazard", "vehicle"].includes(this.actor.type);
    // Roll modes per group (Effects tab): Advantage/Disadvantage until switched back to Normal.
    context.rollModes = Object.entries(ROLL_GROUPS).map(([group, label]) => {
      const mode = sheetRollMode(this.actor, group);
      return { group, label, adv: mode === "advantage", dis: mode === "disadvantage", normal: mode === "normal" };
    });
    context.ruleToggles = ruleToggles(this.actor);
    context.tabs = this._prepareTabs("primary");
    return context;
  }

  /** Toggle an owned source's contextual rules; the source remains visible when switched off. */
  static async #onToggleRule(event, target) {
    if ( !this.isEditable ) return;
    const source = await fromUuid(target.dataset.ruleUuid);
    if ( !source?.isOwner || (source.actor ?? source.parent?.actor ?? source.parent) !== this.actor ) return;
    await source.update({ "flags.n5e.ruleToggle.enabled": source.flags?.n5e?.ruleToggle?.enabled === false });
  }

  /**
   * @override  Each part gets its own view model. A new tab: add it to PARTS, TABS and TAB_PARTS,
   * add a case here that sets context.vm, and write its template.
   */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    const actor = this.actor;
    if ( CharacterSheet.TAB_PARTS.has(partId) ) context.tab = context.tabs[partId];
    switch ( partId ) {
      case "header": context.vm = headerVM(actor); break;
      case "rail":
        context.vm = railVM(actor, visibleRegistry({ ...CONFIG.N5E.conditions, ...CONFIG.N5E.clanConditions },
          { details: rule("conditionCardDetails") ? "full" : "name", owner: actor.isOwner }));
        context.conditionChoices = Object.entries({ ...CONFIG.N5E.conditions, ...CONFIG.N5E.clanConditions })
          .map(([key, c]) => ({ key, label: c.label })).sort((a, b) => a.label.localeCompare(b.label));
        break;
      case "main": context.vm = mainVM(actor); break;
      case "combat":
        context.vm = combatVM(actor);
        try { context.colorKeyOn = game.settings.get("n5e", "combatColorKey") !== false; } catch { context.colorKeyOn = true; }
        break;
      case "jutsu": context.vm = jutsuVM(actor, this.#jutsu); break;
      case "inventory": context.vm = inventoryVM(actor); break;
      case "features":
        context.vm = featuresVM(actor);
        context.vm.conditionCards = conditionCardsFor(actor, CONFIG.N5E.clanConditions);
        break;
      case "effects": context.vm = effectsVM(actor); break;
      case "biography": {
        context.vm = biographyVM(actor);
        const TextEditor = foundry.applications.ux.TextEditor.implementation;
        context.vm.biographyHTML = await TextEditor.enrichHTML(context.vm.biography, { relativeTo: actor });
        // Edit mode shows a raw field editor for every stored field (schema-form.mjs) under the biography.
        if ( this.editMode ) {
          this._rows = buildRows(actor.system.schema, actor._source.system, { skip: new Set(["abilities", "saves", "skills"]) });
          context.rows = this._rows.map(r => ({ ...r, isHeading: r.kind === "heading", isText: r.kind === "text" || r.kind === "list",
            isNumber: r.kind === "number", isCheckbox: r.kind === "checkbox", isSelect: r.kind === "select",
            isHtml: r.kind === "html", isJson: r.kind === "json", indent: r.depth * 12,
            options: r.choices ? Object.entries(r.choices).map(([value, label]) => ({ value, label: typeof label === "object" ? label.label ?? value : label, selected: value === r.value })) : null }));
        }
        break;
      }
    }
    return context;
  }

  /** @override  Turns the raw editor's list inputs (comma-separated text) back into arrays before saving. */
  _processFormData(event, form, formData) {
    const flat = formData.object;
    collapseDuplicates(flat, this.actor._source);
    coerceListInputs(flat, this._rows ?? []);
    return foundry.utils.expandObject(flat);
  }

  /* -------------------------------------------- */
  /*  Rendering hooks                             */
  /* -------------------------------------------- */

  /** @override  The right-click menu on item rows (Edit, Post, Equip, Pin, Duplicate, Delete). */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    const ContextMenu = foundry.applications.ux.ContextMenu.implementation;
    new ContextMenu(this.element, "[data-item-id].n5e-row", this.#itemContextOptions(), { jQuery: false, fixed: true });
  }

  /** @override  Runs after every render: listeners that data-action can't cover. */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.classList.toggle("edit-mode", this.editMode);

    // CCOND1: condition cards on the Features tab drag onto tokens and sheets.
    for ( const el of this.element.querySelectorAll("[data-condition-card]") ) {
      el.addEventListener("dragstart", ev => ev.dataTransfer.setData("text/plain", JSON.stringify({ type: "Item", uuid: el.dataset.conditionCard })));
    }
    // AMP1a: Amp cards on the Amps panel drag onto tokens and sheets.
    for ( const el of this.element.querySelectorAll("[data-amp-card]") ) {
      if ( !el.dataset.ampCard ) continue;
      el.addEventListener("dragstart", ev => ev.dataTransfer.setData("text/plain", JSON.stringify({ type: "Item", uuid: el.dataset.ampCard })));
    }

    // Jutsu search: re-render only the jutsu part, keep focus in the box.
    const search = this.element.querySelector("[data-jutsu-search]");
    if ( search ) {
      search.addEventListener("input", foundry.utils.debounce(ev => {
        this.#jutsu.search = ev.target.value;
        this.#jutsu.refocus = true;
        this.render({ parts: ["jutsu"] });
      }, 200));
      if ( this.#jutsu.refocus ) {
        this.#jutsu.refocus = false;
        search.focus();
        search.setSelectionRange(search.value.length, search.value.length);
      }
    }

    // Ammunition Die: right click steps it up (recovering ammo). Stops the item context menu.
    for ( const btn of this.element.querySelectorAll("[data-ammo-die]") ) {
      btn.addEventListener("contextmenu", async ev => {
        ev.preventDefault();
        ev.stopPropagation();
        if ( !this.isEditable ) return;
        const item = this.actor.items.get(btn.closest("[data-item-id]")?.dataset.itemId);
        if ( item ) await CharacterSheet.stepAmmo(item, -1);
      });
    }

    // Add-condition picker in the rail.
    this.element.querySelector("[data-add-condition]")?.addEventListener("change", async ev => {
      const key = ev.target.value;
      ev.target.value = "";
      if ( key ) await this.actor.addCondition(key, 1, { manual: true });
    });

    // Fields that live on an owned item (class levels, Hijutsu choice): update the item, not the actor.
    for ( const input of this.element.querySelectorAll("[data-item-field]") ) {
      input.addEventListener("change", async ev => {
        ev.stopPropagation();
        const item = this.actor.items.get(ev.target.closest("[data-item-id]")?.dataset.itemId);
        if ( !item ) return;
        let value = ev.target.type === "checkbox" ? ev.target.checked : ev.target.value;
        if ( ev.target.type === "number" ) value = Number(value);
        await item.update({ [ev.target.dataset.itemField]: value });
      });
    }
  }

  /* -------------------------------------------- */
  /*  Drag and drop rules                         */
  /* -------------------------------------------- */

  /**
   * @override  Dropping items onto the sheet. Rules: classes run character creation / replacement,
   * one clan and one background (replace asks first), no duplicate jutsu, drop on Pinned to pin.
   */
  async _onDropItem(event, item) {
    const actor = this.actor;
    // CCOND1: a class or clan condition card dropped here is applied to this creature, not added.
    if ( item.type === "condition" ) {
      const cards = await import("../../workflow/condition-cards.mjs");
      const key = cards.keyForCard(item.uuid) ?? cards.registerCard(item);
      return cards.applyConditionCard(actor, key, { applier: cards.applierFor() }).catch(e => ui.notifications.warn(e.message));
    }
    // AMP1a: an Amp card dropped here starts that Amp on this creature (the applier: the selected
    // token's actor or the user's character, else this creature).
    if ( item.type === "amp" ) {
      const amps = await import("../../workflow/amp-cards.mjs");
      const key = amps.keyForAmp(item.uuid) ?? amps.registerAmp(item);
      const applier = canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? actor;
      return amps.applyAmp(actor, key, { applier }).catch(e => ui.notifications.warn(e.message));
    }
    // FIN1: another creature's physical item dropped here is given, not copied.
    if ( item.parent instanceof Actor && item.parent !== actor ) {
      // PRESTD1 Part C: from a loot pile or the stash it is taken; from a merchant it is bought.
      if ( item.parent.type === "loot" ) {
        const loot = await import("../../workflow/loot.mjs");
        if ( item.parent.system.mode === "merchant" ) await loot.buyFromMerchant(item, { buyer: actor });
        else await loot.takeFromLoot(item, { target: actor });
        return null;
      }
      const { transferFromDrop } = await import("../../workflow/transfer.mjs");
      if ( await transferFromDrop(item, actor) ) return null;
      // King Q-F2: no copying items out of a sheet you don't own.
      if ( !game.user.isGM && !item.parent.isOwner ) {
        ui.notifications.warn(tr("N5E.Sheet.YouCanTTakeItems", null, "You can't take items from a creature you don't own. Ask the GM."));
        return null;
      }
    }
    if ( !this.actor.isOwner ) return null;

    // Dropping one of our own items on the Pinned strip pins it.
    if ( item.parent === actor ) {
      if ( event.target.closest?.("[data-pin-zone]") ) return this.#pin(item.id, true);
      return super._onDropItem(event, item);
    }

    // A class runs character creation (level 1 choices); replacing one removes everything it granted.
    if ( item.type === "class" ) return this.#dropClass(item);
    if ( item.type === "background" && item.flags?.n5e?.background ) return (await this.#startingScoresFirst()) ? addBackground(actor, item) : null;
    if ( item.type === "clan" && item.flags?.n5e?.clanPackage ) return (await this.#startingScoresFirst()) ? addClan(actor, item) : null;

    // One clan, background: replacing asks first.
    if ( ["clan", "background"].includes(item.type) ) {
      const existing = actor.items.find(i => i.type === item.type);
      if ( existing ) {
        const multiclass = item.type === "class" && game.settings.get("n5e", "multiclassing");
        if ( !multiclass ) {
          const ok = await foundry.applications.api.DialogV2.confirm({
            window: { title: tr("N5E.Sheet.Replace2", { existingName: existing.name }, "Replace {existingName}?") },
            content: `<p>${this.actor.name} already has the ${game.i18n.localize(`TYPES.Item.${item.type}`)} `
              + `<strong>${existing.name}</strong>. Replace it with <strong>${item.name}</strong>?</p>`,
            rejectClose: false
          });
          if ( !ok ) return null;
          await existing.delete();
        }
      }
    }

    // A jutsu the character already knows.
    if ( item.type === "jutsu" ) {
      const key = item.system.identifier || fullName(item);
      if ( actor.items.some(i => i.type === "jutsu" && (i.system.identifier || fullName(i)) === key) ) {
        ui.notifications.warn(tr("N5E.Sheet.AlreadyKnows", { actorName: actor.name, itemName: item.name }, "{actorName} already knows {itemName}."));
        return null;
      }
      // NT1: it takes a class or bonus slot and is stamped with this level; broken rules only alert.
      const { learnJutsu } = await import("../../workflow/learn-jutsu.mjs");
      const created = await learnJutsu(actor, item);
      if ( created && event.target.closest?.("[data-pin-zone]") ) await this.#pin(created.id, true);
      return created;
    }

    // LVL1 L3: a conditional Bonus Jutsu grant is read against what the character had before this item.
    const cond = item.type === "feat" ? item.system.bonusJutsu?.condition : "";
    const had = cond ? (await import("../../rules/jutsu-slots.mjs")).conditionHolds(actor, cond) : null;
    // LVL1 L4: a feat dropped with unmet prerequisites is added, and the GM and player are alerted.
    const { featPrereqProblems } = await import("../../rules/feat-prereqs.mjs");
    const { isFeatItem } = await import("../../rules/keywords.mjs");
    const missing = item.type === "feat" && isFeatItem(item) ? featPrereqProblems(actor, item) : [];
    const created = await super._onDropItem(event, item);
    if ( created && missing.length ) {
      const { alertLearning } = await import("../../workflow/learn-jutsu.mjs");
      await alertLearning(actor, item.name, [`prerequisites not met: ${missing.join("; ")}.`], "took the feat");
    }
    if ( cond ) for ( const c of [created].flat().filter(Boolean) ) await c.setFlag("n5e", "conditionMet", had);
    if ( created && event.target.closest?.("[data-pin-zone]") ) await this.#pin(created.id, true);
    // NT1: a feature, feat or trait that names jutsu grants them outright (Bonus Jutsu).
    const made = [created].flat().filter(i => i?.type === "feat");
    if ( made.length ) {
      const { grantFeatureJutsu } = await import("../../workflow/learn-jutsu.mjs");
      await grantFeatureJutsu(actor, made);
    }
    return created;
  }

  /** CREATE1 C2 (King): choose a class, clan or background from the compendium; then the same as dropping it. */
  static async #onPickOrigin(event, target) {
    const kind = target.dataset.kind;
    const { default: CompendiumBrowser } = await import("../browser/compendium-browser.mjs");
    const uuid = await CompendiumBrowser.pick({ type: kind, actor: this.actor });
    if ( !uuid ) return null;
    const doc = await fromUuid(uuid);
    return doc ? this._onDropItem(null, doc) : null;
  }

  /** King 2026-11-25: set or change the starting ability scores. */
  static async #onStartingScores() {
    const { setStartingScores } = await import("../../workflow/ability-scores.mjs");
    return setStartingScores(this.actor);
  }

  /** King 2026-11-25: a new character (no class yet) sets its starting scores before a class, clan or background. */
  async #startingScoresFirst() {
    const actor = this.actor;
    if ( actor.items.some(i => i.type === "class") ) return true;
    const { ensureStartingScores } = await import("../../workflow/ability-scores.mjs");
    if ( await ensureStartingScores(actor) ) return true;
    ui.notifications.warn(tr("N5E.Sheet.SetSStartingAbilityScores", { actorName: actor.name }, "Set {actorName}'s starting ability scores first (or choose \"Already set by hand\")."));
    return false;
  }

  /** Drop a class: confirm replacement, add it at level 1, run the level 1 choices (cancel removes it). */
  async #dropClass(item) {
    const actor = this.actor;
    if ( !await this.#startingScoresFirst() ) return null;
    const existing = actor.items.find(i => i.type === "class");
    if ( existing && !game.settings.get("n5e", "multiclassing") ) {
      const ok = await foundry.applications.api.DialogV2.confirm({
        window: { title: tr("N5E.Sheet.Replace2", { existingName: existing.name }, "Replace {existingName}?") },
        content: `<p>${actor.name} already has the class <strong>${existing.name}</strong> (level ${existing.system.levels}). `
          + `Replacing it removes every feature, choice, ASI and jutsu its levels granted, then starts <strong>${item.name}</strong> at 1st level.</p>`,
        rejectClose: false
      });
      if ( !ok ) return null;
      await removeClass(actor, existing);
    }
    const [cls] = await actor.createEmbeddedDocuments("Item", [freshClassData(item)]);
    const applied = await LevelUpDialog.open(actor, cls, 1);
    if ( !applied && actor.items.get(cls.id) ) await cls.delete();
    return applied ? cls : null;
  }

  /* -------------------------------------------- */
  /*  Context menu                                */
  /* -------------------------------------------- */

  /** Right-click menu entries for item rows; `condition` hides an entry when it doesn't apply. */
  #itemContextOptions() {
    const item = li => this.actor.items.get(li.dataset.itemId);
    const owner = () => this.actor.isOwner;
    return [
      // PRESTD1 Part B: jutsu scrolls.
      ...scrollContextOptions(item, owner),
      // IDENT1: identify, reveal, make unidentified.
      ...identifyContextOptions(item, owner),
      ...wandContextOptions(item, owner),
      { name: tr("N5E.Sheet.EditInFreeformWindow", null, "Edit in Freeform window"), icon: "<i class=\"fa-solid fa-wand-sparkles\"></i>",
        condition: li => owner() && !!item(li)?.flags?.n5e?.freeform,
        callback: li => import("../npc/freeform-window.mjs").then(m => m.default.openFor(item(li))) },
      { name: tr("N5E.Sheet.Edit", null, "Edit"), icon: "<i class=\"fa-solid fa-pen-to-square\"></i>", condition: owner,
        callback: li => item(li)?.sheet.render(true) },
      { name: tr("N5E.Sheet.PostToChat", null, "Post to chat"), icon: "<i class=\"fa-solid fa-comment\"></i>",
        callback: li => { const i = item(li); if ( i ) postItemCard(i); } },
      { name: tr("N5E.Sheet.EquipUnequip", null, "Equip / Unequip"), icon: "<i class=\"fa-solid fa-shield-halved\"></i>",
        condition: li => owner() && ["weapon", "armor", "container"].includes(item(li)?.type),
        callback: li => { const i = item(li); i?.update({ "system.equipped": !i.system.equipped }); } },
      { name: tr("N5E.Sheet.PinUnpin", null, "Pin / Unpin"), icon: "<i class=\"fa-solid fa-thumbtack\"></i>", condition: owner,
        callback: li => this.#pin(li.dataset.itemId) },
      { name: tr("N5E.Sheet.Duplicate", null, "Duplicate"), icon: "<i class=\"fa-solid fa-copy\"></i>",
        condition: li => owner() && !["class", "clan", "background", "jutsu"].includes(item(li)?.type),
        callback: li => { const i = item(li); if ( i ) i.clone({ name: tr("N5E.Sheet.Copy", { iName: i.name }, "{iName} (copy)") }, { save: true }); } },
      { name: tr("N5E.Sheet.Delete", null, "Delete"), icon: "<i class=\"fa-solid fa-trash\"></i>", condition: owner,
        callback: li => item(li)?.deleteDialog() }
    ];
  }

  /** Pin or unpin an item on the Main tab (stored in actor flags). */
  async #pin(itemId, force) {
    const pins = [...(this.actor.getFlag("n5e", "pins") ?? [])];
    const has = pins.includes(itemId);
    if ( force === true && has ) return null;
    const next = has ? pins.filter(id => id !== itemId) : [...pins, itemId];
    return this.actor.setFlag("n5e", "pins", next);
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  // Handlers receive (event, target) where target is the element with data-action. Most find their
  // item through the nearest [data-item-id] ancestor.
  static #itemFrom(target) {
    return this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
  }

  /** Tab buttons: switch the visible tab part (Foundry's changeTab). */
  /** The Browse button (Jutsu tab): the Compendium Browser on that tab. */
  static #onOpenBrowser(event, target) {
    // NT1: from the Jutsu tab, the browser learns for this character (banner) with the class's rank preset.
    if ( target.dataset.browserTab === "jutsu" && this.actor.type === "character" ) {
      const rank = this.actor.system.grants?.maxRank;
      const R = ["E", "D", "C", "B", "A", "S"];
      return game.n5e.browser("jutsu", { learning: this.actor, filters: target.dataset.learn && rank ? { rank: R.slice(0, R.indexOf(rank) + 1) } : null });
    }
    game.n5e.browser(target.dataset.browserTab);
  }

  /** FIN5: give ryo to another player character or Allied NPC (King Q-F3). */
  static async #onGiveRyo() {
    if ( !this.isEditable ) return null;
    const { promptGiveRyo } = await import("../../workflow/transfer.mjs");
    return promptGiveRyo(this.actor);
  }

  /** PRESTD1 Part D: craft an item from the Equipment compendium with a toolkit check. */
  static async #onCraft() {
    if ( !this.isEditable ) return null;
    const { promptCraft } = await import("../../workflow/crafting.mjs");
    return promptCraft(this.actor);
  }

  /** CCOND1: apply a condition card from the Features tab to the user's targeted tokens. */
  static async #onApplyConditionCard(event, target) {
    const key = target.closest("[data-condition-key]")?.dataset.conditionKey;
    const targets = [...game.user.targets].map(t => t.actor).filter(Boolean);
    if ( !key ) return;
    if ( !targets.length ) return ui.notifications.info(tr("N5E.Sheet.TargetOneOrMoreCreatures", null, "Target one or more creatures first (or drag the card onto a token)."));
    const { applyConditionCard } = await import("../../workflow/condition-cards.mjs");
    for ( const t of targets ) await applyConditionCard(t, key, { applier: this.actor }).catch(e => ui.notifications.warn(e.message));
  }

  /**
   * AMP1a: Activate on the Amps panel. With creatures targeted it gives them the Amp; otherwise it
   * starts on this creature, or ends it when it is already on.
   */
  static async #onActivateAmp(event, target) {
    const key = target.closest("[data-amp-key]")?.dataset.ampKey;
    if ( !key ) return;
    const amps = await import("../../workflow/amp-cards.mjs");
    const targets = [...game.user.targets].map(t => t.actor).filter(Boolean);
    if ( targets.length ) {
      for ( const t of targets ) await amps.applyAmp(t, key, { applier: this.actor }).catch(e => ui.notifications.warn(e.message));
      return;
    }
    if ( target.getAttribute("aria-pressed") === "true" ) return amps.endAmp(this.actor, key);
    return amps.applyAmp(this.actor, key, { applier: this.actor }).catch(e => ui.notifications.warn(e.message));
  }

  /** AMP1f (King Q-F9): Change on an active Amp whose pick can change. */
  static async #onChangeAmpChoice(event, target) {
    const id = target.closest("[data-effect-id]")?.dataset.effectId;
    if ( !id ) return;
    const { changeAmpChoice } = await import("../../workflow/amp-cards.mjs");
    return changeAmpChoice(this.actor, id);
  }

  /** AMP1f batch 3 (King Q-F11): a button on an active Amp (Blade Heart: Parrying stance). */
  static async #onAmpButton(event, target) {
    const id = target.closest("[data-effect-id]")?.dataset.effectId;
    if ( !id ) return;
    const { useAmpButton } = await import("../../workflow/amp-cards.mjs");
    return useAmpButton(this.actor, id, Number(target.dataset.index));
  }

  /** AMP1a: End on an active Amp. */
  static async #onEndAmp(event, target) {
    const id = target.closest("[data-effect-id]")?.dataset.effectId;
    if ( !id ) return;
    const { endAmp } = await import("../../workflow/amp-cards.mjs");
    return endAmp(this.actor, id);
  }

  static #onTab(event, target) {
    this.changeTab(target.dataset.tab, target.dataset.group ?? "primary");
  }

  /** Pencil toggle: edit mode shows editable fields, delete buttons and the raw field editor. */
  /** Roll-mode toggle for one group (d20, damage, healing, other), until set back to Normal (King 2026-11-13). */
  static async #onSetRollMode(event, target) {
    const { mode, group } = target.dataset;
    if ( !["normal", "advantage", "disadvantage"].includes(mode) || !(group in ROLL_GROUPS) ) return;
    const current = Object.fromEntries(Object.keys(ROLL_GROUPS).map(g => [g, sheetRollMode(this.actor, g)]));
    current[group] = mode;
    const stored = Object.fromEntries(Object.entries(current).filter(([, m]) => m !== "normal"));
    await this.actor.update(Object.keys(stored).length ? { "flags.n5e.==rollMode": stored } : { "flags.n5e.-=rollMode": null });
  }

  static #onToggleMode() {
    this.#editMode = !this.#editMode;
    this.render();
  }

  /** Click the portrait: Foundry file picker for the actor image. */
  static async #onEditImage() {
    if ( !this.isEditable ) return;
    const FilePicker = foundry.applications.apps.FilePicker.implementation;
    return new FilePicker({ type: "image", current: this.actor.img,
      callback: path => this.actor.update({ img: path }) }).browse();
  }

  /** Open an owned item's sheet. */
  static #onEditItem(event, target) {
    CharacterSheet.#itemFrom.call(this, target)?.sheet.render(true);
  }

  /** Delete an owned item (asks first). */
  static async #onDeleteItem(event, target) {
    const item = CharacterSheet.#itemFrom.call(this, target);
    if ( !item ) return;
    // LVL1 L1: granted jutsu can't be voluntarily unlearned: deleting one alerts the player and the GM.
    const { grantedBy, alertLearning } = await import("../../workflow/learn-jutsu.mjs");
    const from = grantedBy(this.actor, item);
    const deleted = await item.deleteDialog();
    if ( deleted && from ) await alertLearning(this.actor, item.name, [`a jutsu granted by ${from}; granted jutsu can't be voluntarily unlearned.`], "unlearned");
  }

  /** "Use" on an item row: jutsu cast, weapons attack, features pay their cost, others post a card. */
  static async #onUseItem(event, target) {
    const item = CharacterSheet.#itemFrom.call(this, target);
    if ( !item ) return;
    // Jutsu cast (dialog; Alt+click casts at base rank), weapons attack, features pay their cost.
    // The cast dialog always opens (ROLL1c: no key combinations).
    if ( item.type === "jutsu" ) return castJutsu(this.actor, item);
    if ( item.type === "weapon" && target.dataset.attackMode === "unjam" ) return unjamWeapon(this.actor, item);
    // FIN2a: a weapon's Disarm or Trip property runs the skill action in place of an attack.
    if ( item.type === "weapon" && target.dataset.attackMode?.startsWith("skill:") ) {
      return rollD20(this.actor, "skillAction", target.dataset.attackMode.slice(6), { event, weaponId: item.id });
    }
    if ( item.type === "weapon" ) return attackWithWeapon(this.actor, item, { event, mode: target.dataset.attackMode ?? "" });
    if ( item.type === "feat" ) return useFeature(this.actor, item);
    await postItemCard(item, { rank: this.#jutsu.castRank[item.id] });
  }

  /** Equip or unequip a weapon, armor or container. */
  static async #onToggleEquip(event, target) {
    const item = CharacterSheet.#itemFrom.call(this, target);
    if ( item && "equipped" in item.system ) await item.update({ "system.equipped": !item.system.equipped });
  }

  /** Edit mode: set a skill's, save's or discipline's Mastery by hand (King 2026-11-25). */
  static async #onManualMastery(event, target) {
    event.preventDefault();
    event.stopPropagation();
    if ( !this.isEditable ) return;
    const sources = setManualMastery(this.actor._source.system.mastery?.sources, target.dataset.target, Number(target.dataset.n));
    await this.actor.update({ "system.mastery.sources": sources });
  }

  /** Jutsu tab: open the jutsu's window (its text, the cast options and Cast) instead of casting at once. */
  static async #onJutsuDetails(event, target) {
    const item = CharacterSheet.#itemFrom.call(this, target);
    if ( item?.type === "jutsu" ) return castJutsu(this.actor, item, { details: true });
  }

  /** Pin or unpin an item on the Main tab. */
  static async #onTogglePin(event, target) {
    const id = target.closest("[data-item-id]")?.dataset.itemId;
    if ( id ) await this.#pin(id);
  }

  /** Jutsu tab: expand a row to show its full text. */
  static #onToggleExpand(event, target) {
    const id = target.closest("[data-item-id]")?.dataset.itemId;
    if ( !id ) return;
    const set = this.#jutsu.expanded;
    if ( set.has(id) ) set.delete(id);
    else set.add(id);
    this.render({ parts: ["jutsu"] });
  }

  /** Jutsu tab: pick the rank a jutsu will be cast at (upcasting). */
  static #onCastRank(event, target) {
    const id = target.closest("[data-item-id]")?.dataset.itemId;
    if ( !id ) return;
    this.#jutsu.castRank[id] = target.dataset.rank;
    this.render({ parts: ["jutsu"] });
  }

  /** Jutsu tab: show jutsu as rows or as pills (remembered for this user). */
  static async #onJutsuView(event, target) {
    this.#jutsu.view = target.dataset.view === "pills" ? "pills" : "rows";
    this.render({ parts: ["jutsu"] });
    await game.user.setFlag("n5e", "jutsuView", this.#jutsu.view).catch(() => null);
  }

  /** Jutsu tab: discipline filter buttons. */
  static #onJutsuFilter(event, target) {
    this.#jutsu.discipline = target.dataset.discipline ?? "";
    this.render({ parts: ["jutsu"] });
  }

  /** Ammunition Die one step down (d8 > d6 > d4 > 1 > 0); at 0 the item is used up and removed. */
  static async #onAmmoDown(event, target) {
    const item = CharacterSheet.#itemFrom.call(this, target);
    if ( item ) await CharacterSheet.stepAmmo(item, 1);
  }

  /** Ammunition Die step (shared with attacks). */
  static async stepAmmo(item, delta) {
    return stepAmmo(item, delta);
  }

  /** Toolkit charge pips: click sets the charges to that pip (clicking the last filled one removes it). */
  static async #onSetCharge(event, target) {
    const item = CharacterSheet.#itemFrom.call(this, target);
    if ( !item ) return;
    const idx = Number(target.dataset.idx);
    const value = item.system.charges.value === idx + 1 ? idx : idx + 1;
    await item.update({ "system.charges.value": value });
  }

  /** Click a Will of Fire pip to set the count (0-3). */
  static async #onSetWillOfFire(event, target) {
    const n = Number(target.dataset.value);
    const value = this.actor.system.willOfFire.value === n ? n - 1 : n;
    await this.actor.update({ "system.willOfFire.value": Math.max(0, value) });
  }

  /** Click a Chain box to set the Chain rank by hand (players may hold or opt out). */
  static async #onSetChain(event, target) {
    const n = Number(target.dataset.value);
    const value = this.actor.system.combat.chain.value === n ? n - 1 : n;
    await this.actor.update({ "system.combat.chain.value": Math.max(0, value) });
  }

  /** Rail −/+ on a condition: change its ranks (0 removes it). */
  static async #onChangeRanks(event, target) {
    const effect = this.actor.effects.get(target.closest("[data-effect-id]")?.dataset.effectId);
    if ( !effect ) return;
    const max = effect.system.maxRanks === 0 ? Infinity : effect.system.maxRanks ?? 1;
    const ranks = Math.max(0, Math.min(max, effect.system.ranks + (Number(target.dataset.delta) || 0)));
    if ( ranks === 0 ) await effect.delete();
    else await effect.update({ "system.ranks": ranks });
  }

  /** Switch an Active Effect on or off (also picks which Amp applies under Amp limits). */
  static async #onToggleEffect(event, target) {
    const effect = this.actor.effects.get(target.closest("[data-effect-id]")?.dataset.effectId);
    await effect?.update({ disabled: !effect.disabled });
  }

  /** Remove an Active Effect. */
  static async #onDeleteEffect(event, target) {
    await this.actor.effects.get(target.closest("[data-effect-id]")?.dataset.effectId)?.delete();
  }

  /** Open an Active Effect's sheet. */
  static #onEditEffect(event, target) {
    this.actor.effects.get(target.closest("[data-effect-id]")?.dataset.effectId)?.sheet.render(true);
  }

  /** Enter a stance, or leave it when it is the active one (one stance at a time). */
  static async #onEnterStance(event, target) {
    const id = target.closest("[data-item-id]")?.dataset.itemId;
    const current = this.actor.system.combat.activeStance;
    await this.actor.update({ "system.combat.activeStance": current === id ? "" : id });
  }

  /** Resource pool segments: click sets the pool to that value (clicking the current value lowers it by 1). */
  static async #onSetPool(event, target) {
    const pool = target.closest("[data-pool]")?.dataset.pool;
    if ( !pool ) return;
    const n = Number(target.dataset.value);
    const current = this.actor.system.resources[pool]?.value ?? 0;
    await this.actor.update({ [`system.resources.${pool}.value`]: current === n ? n - 1 : n });
  }

  /** Click a use segment: set remaining uses to that many (clicking the last filled one spends it). */
  static async #onSetUses(event, target) {
    const item = CharacterSheet.#itemFrom.call(this, target);
    const max = item?.system.uses?.maxValue ?? 0;
    if ( !max ) return;
    const n = Number(target.dataset.value);
    const remaining = max - item.system.uses.spent;
    const next = remaining === n ? n - 1 : n;
    await item.update({ "system.uses.spent": Math.max(0, max - next) });
  }

  /** Post a core combat action or skill action to chat. */
  static async #onUseAction(event, target) {
    // Skill actions roll their check (with the tier penalty); core actions post their rules card.
    if ( target.dataset.kind === "skill" ) return rollD20(this.actor, "skillAction", target.dataset.key, { event });
    if ( target.dataset.key === "unarmed" ) return attackWithWeapon(this.actor, null, { event });
    await postActionCard(this.actor, target.dataset.kind, target.dataset.key);
  }

  /** Roll a d20 from the sheet: data-roll (ability|save|skill|tool|attack), data-key. */
  static async #onRoll(event, target) {
    event.preventDefault();
    return rollD20(this.actor, target.dataset.roll, target.dataset.key, { event });
  }

  /** Fury tracker +/−. */
  static async #onChangeFury(event, target) {
    return changeFury(this.actor, Number(target.dataset.delta) || 0);
  }

  /** 8-Inner Gates: open the next gate (dialog picks the action used). */
  static async #onOpenGate() {
    return openNextGate(this.actor);
  }

  /** 8-Inner Gates: close them (Exhaustion, Bruised, death as the gates say). */
  static async #onCloseGates() {
    return closeGates(this.actor);
  }

  /** Marks tracker: Mark the targeted creatures with this jutsu. */
  static async #onPlaceMark(event, target) {
    return placeMarks(this.actor, target.closest("[data-item-id]")?.dataset.itemId);
  }

  /** Rail hand icon: try to end a condition with its removal check. */
  static async #onTryEndCondition(event, target) {
    const effect = this.actor.effects.get(target.closest("[data-effect-id]")?.dataset.effectId);
    if ( effect ) return tryEndCondition(this.actor, effect, event);
  }

  /** Header Short / Long / Full Rest buttons. */
  /** QREF1: the Quick Reference window (applications/quick-ref.mjs). */
  static async #onQuickRef() {
    return (await import("../quick-ref.mjs")).default.open(this.actor);
  }

  /** BUG1: the Report window, noting which character it came from. */
  /** TRADE1: pick another player's character and open a trade. */
  static async #onTrade() {
    const others = game.actors.filter(a => a !== this.actor && a.type === "character" && game.users.some(u => !u.isGM && a.testUserPermission(u, "OWNER")));
    if ( !others.length ) return ui.notifications.info(tr("N5E.Sheet.NoOneToTrade", null, "No other player characters to trade with."));
    const { DialogV2 } = foundry.applications.api;
    const id = await DialogV2.prompt({ window: { title: tr("N5E.Sheet.TradeWith", null, "Trade with…") },
      content: `<select name="actor">${others.map(a => `<option value="${a.id}">${foundry.utils.escapeHTML(a.name)}</option>`).join("")}</select>`,
      ok: { label: tr("N5E.Sheet.StartTrade", null, "Start trade"), callback: (event, button) => button.form.elements.actor.value }, rejectClose: false });
    const target = id ? game.actors.get(id) : null;
    if ( target ) await import("../../workflow/trade.mjs").then(m => m.startTrade(this.actor, target)).catch(e => ui.notifications.warn(e.message));
  }

  static async #onReport() {
    return (await import("../report-form.mjs")).default.open(`Character sheet: ${this.actor.name} (${this.actor.uuid})`);
  }

  static async #onRest(event, target) {
    return restDialog(this.actor, target.dataset.rest);
  }

  /** Rail death-save button (at 0 HP). */
  static async #onDeathSave() {
    return rollDeathSave(this.actor);
  }

  /** Initiative from the sheet (sets the combatant's initiative when in combat; Adaptive Initiative asks). */
  static async #onRollInit(event) {
    return rollInitiative(this.actor, { event });
  }

  /**
   * Mark or clear concentration on a jutsu. Upkeep uses the cost paid at casting; until casting
   * records it (Phase 3), the jutsu's current cost is stored when you mark it.
   */
  /** LEFT1 P1: show or hide the jutsu color key on the Combat tab (each user's own choice). */
  static async #onToggleColorKey() {
    let on = true;
    try { on = game.settings.get("n5e", "combatColorKey") !== false; } catch { /* not registered: shown */ }
    await game.settings.set("n5e", "combatColorKey", !on);
    return this.render();
  }

  static async #onToggleConcentration(event, target) {
    const id = target.closest("[data-item-id]")?.dataset.itemId;
    const item = this.actor.items.get(id);
    const current = [...(this.actor.system.combat.concentrating ?? [])];
    if ( current.includes(id) ) {
      return this.actor.update({ "system.combat.concentrating": current.filter(x => x !== id),
        [`flags.n5e.concentrationPaid.-=${id}`]: null });
    }
    if ( current.length >= (this.actor.system.concentration?.max ?? 2) ) {
      ui.notifications.warn(tr("N5E.Sheet.IsAlreadyConcentratingOnThe", { actorName: this.actor.name }, "{actorName} is already concentrating on the maximum number of jutsu. End one first."));
      return null;
    }
    return this.actor.update({ "system.combat.concentrating": [...current, id],
      [`flags.n5e.concentrationPaid.${id}`]: item?.system.live?.cost ?? item?.system.cost?.value ?? 0 });
  }

  /** Clear the armed Combo (the Finisher window passed). */
  static async #onToggleCombo() {
    return this.actor.update({ "flags.n5e.combo": null });
  }

  /** Mark an action-economy slot used or available. */
  static async #onToggleEconomy(event, target) {
    const key = target.dataset.key;
    const used = !!this.actor.getFlag("n5e", "economy")?.[key];
    return this.actor.update({ [`flags.n5e.economy.${key}`]: !used });
  }

  /** Reset Chain to 0 and hide the tracker. */
  static async #onResetChain() {
    return this.actor.update({ "system.combat.chain.value": 0, "system.combat.chain.active": false });
  }

  /** Level Up: the next level of the character's class. */
  static async #onLevelUp(event, target) {
    const cls = this.actor.items.get(target.dataset.classId) ?? this.actor.items.find(i => i.type === "class");
    if ( !cls ) return ui.notifications.warn(tr("N5E.Sheet.DropAClassOnThe", null, "Drop a class on the sheet first."));
    const next = (cls.system.levels ?? 0) + 1;
    if ( next > 20 ) return ui.notifications.info(tr("N5E.Sheet.IsAlreadyLevel20", { clsName: cls.name }, "{clsName} is already level 20."));
    // LVL1 L6: the GM's leveling rules (XP, granted levels, the gate).
    const { actorLevelState } = await import("../../rules/leveling.mjs");
    const { rule } = await import("../../rules-settings.mjs");
    const state = actorLevelState(this.actor, { rule, isGM: game.user.isGM });
    if ( !state.allowed ) return ui.notifications.warn(state.reason);
    return LevelUpDialog.open(this.actor, cls, next);
  }

  /** LVL1 L5: open the Level History (what each level gave; change a past level's choices). */
  static async #onLevelHistory(event, target) {
    const cls = this.actor.items.get(target.dataset.classId) ?? this.actor.items.find(i => i.type === "class");
    if ( !cls ) return ui.notifications.warn(tr("N5E.Sheet.DropAClassOnThe", null, "Drop a class on the sheet first."));
    const { default: LevelHistory } = await import("../level-history.mjs");
    return new LevelHistory(this.actor, cls).render(true);
  }

  /** Remove the highest class level and everything it granted. */
  static async #onLevelDown(event, target) {
    const cls = this.actor.items.get(target.dataset.classId) ?? this.actor.items.find(i => i.type === "class");
    if ( !cls ) return null;
    const level = cls.system.levels;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: tr("N5E.Sheet.RemoveLevel", { clsName: cls.name, level }, "Remove {clsName} level {level}?") },
      content: `<p>This removes the features, choices, jutsu, feat and ability increase gained at ${cls.name} level ${level}`
        + `${level === 1 ? ", and the class itself" : ""}, and gives back the XP or granted level it spent.</p>`,
      rejectClose: false
    });
    if ( ok ) await revertLevel(this.actor, cls);
    return null;
  }
}
