/**
 * HUD1: the N5e token action HUD (King 2026-12-24, docs/HUD1_SPEC.md). View model:
 * view-models/token-hud.mjs. Template: templates/hud/token-hud.hbs. Styles: styles/token-hud.css.
 *
 *   When it shows   In combat, for the token the user controls when it is a combatant they own
 *                   (client setting "tokenHudInCombat"). At any time, from the N5e button on the
 *                   token's right-click HUD (King: "a button that appears around their token").
 *   What it does    The Combat tab's own actions, run the same way the sheet runs them: jutsu open
 *                   the cast dialog, weapons attack, features pay their cost, core actions post their
 *                   card. Turn economy toggles, End turn (on your own turn), open sheet, close.
 *   Theme           The character's sheet design (Default, Dossier, Classic, Glass, Ink, Scroll, One UI).
 *   Layout          Each user's own (client setting "tokenHudLayout"): bar, radial (on the token),
 *                   hotbar, fan, strip. Every layout uses the Shinobi Dossier sheet's formatting.
 */
import { stepKey, activates } from "../rules/a11y.mjs";
import { hudVM, radialPanelLayout, hotbarPlacement } from "../view-models/token-hud.mjs";
import { castJutsu } from "../workflow/cast.mjs";
import { attackWithWeapon, unjamWeapon } from "../workflow/attack.mjs";
import { useFeature } from "../workflow/use-feature.mjs";
import { rollD20 } from "../dice/roll.mjs";
import { postItemCard, postActionCard } from "../chat/card.mjs";

const TEMPLATE = "systems/n5e/templates/hud/token-hud.hbs";
const G = () => globalThis.game;

const setting = (key, fallback) => { try { return G().settings.get("n5e", key); } catch { return fallback; } };

/** Can this user's HUD show this token? Characters they own. */
export function hudEligible(token) {
  const actor = token?.actor;
  // COMBO1c (King 2026-12-28): NPCs too, for the GM or the NPC's owner.
  return !!actor && ["character", "npc"].includes(actor.type) && actor.isOwner;
}

/** Should the HUD open by itself for this token? (in a started combat, as a combatant) */
export function autoShows(token) {
  if ( !setting("tokenHudInCombat", true) || !hudEligible(token) ) return false;
  const combat = G().combat;
  return !!combat?.started && !!combat.combatants?.some?.(c => c.tokenId === (token.document?.id ?? token.id));
}

/** Run one HUD action the way the character sheet runs it (character-sheet.mjs #onUseItem/#onUseAction). */
export async function runPill(actor, target, event) {
  const main = target.closest(".pill-main") ?? target;
  const id = main.closest("[data-item-id]")?.dataset.itemId;
  if ( main.dataset.action === "useAction" ) {
    if ( main.dataset.kind === "skill" ) return rollD20(actor, "skillAction", main.dataset.key, { event });
    if ( main.dataset.key === "unarmed" ) return attackWithWeapon(actor, null, { event });
    return postActionCard(actor, main.dataset.kind, main.dataset.key);
  }
  const item = id ? actor.items.get(id) : null;
  if ( !item ) return;
  const mode = main.dataset.attackMode ?? "";
  if ( item.type === "jutsu" ) return castJutsu(actor, item);
  if ( item.type === "weapon" && mode === "unjam" ) return unjamWeapon(actor, item);
  if ( item.type === "weapon" && mode.startsWith("skill:") ) return rollD20(actor, "skillAction", mode.slice(6), { event, weaponId: item.id });
  if ( item.type === "weapon" ) return attackWithWeapon(actor, item, { event, mode });
  if ( item.type === "feat" ) return useFeature(actor, item);
  return postItemCard(item);
}

class TokenActionHud {
  /** @type {HTMLElement|null} */ element = null;
  tokenId = null;
  pinned = false;
  ui = { tab: "all", cost: "all", page: 0 };
  #timer = null;

  get token() { return this.tokenId ? globalThis.canvas?.tokens?.get(this.tokenId) ?? null : null; }
  get actor() { return this.token?.actor ?? null; }

  /** Show the HUD for a token. pinned: opened by hand (stays until closed or another token is opened). */
  show(token, { pinned = false } = {}) {
    if ( !hudEligible(token) ) return;
    if ( this.tokenId !== token.id ) this.ui = { tab: "all", cost: "all", page: 0 };
    this.tokenId = token.id;
    this.pinned = pinned || (this.pinned && this.tokenId === token.id);
    return this.render();
  }

  hide() {
    this.tokenId = null;
    this.pinned = false;
    this.element?.remove();
    this.element = null;
  }

  toggle(token) {
    if ( this.element && this.tokenId === token.id ) return this.hide();
    return this.show(token, { pinned: true });
  }

  /** A11Y1: move to the next (1) or previous (-1) tab. */
  stepTab(dir = 1) {
    if ( !this.element ) return;
    const keys = [...this.element.querySelectorAll('[data-action="hudTab"]')].map(b => b.dataset.group ?? b.dataset.tab);
    const unique = [...new Set(keys)];
    const active = this.element.querySelector('[data-action="hudTab"][aria-selected="true"]')?.dataset.group;
    const next = stepKey(unique, active ?? this.ui.tab, dir);
    if ( next == null ) return;
    this.ui.tab = next;
    this.ui.page = 0;
    return this.render();
  }

  /** Re-draw soon (many updates arrive together). */
  refresh() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.render(), 50);
  }

  async render() {
    const token = this.token, actor = this.actor;
    if ( !token || !actor ) return this.hide();
    const layout = setting("tokenHudLayout", "radial");
    const vm = hudVM(actor, { layout, ...this.ui });
    const combat = G().combat;
    // King 2026-12-24: End turn shows in every layout; it works on your own turn in a started combat.
    vm.canEndTurn = !!combat?.started && combat.combatant?.tokenId === token.id && actor.isOwner;
    vm.endTurnTip = vm.canEndTurn ? "End your turn" : !combat?.started ? "No combat has started" : "It isn't this token's turn";
    vm.editable = false;
    const html = await foundry.applications.handlebars.renderTemplate(TEMPLATE, vm);
    if ( !this.element ) {
      this.element = document.createElement("div");
      this.element.id = "n5e-token-hud";
      this.element.addEventListener("click", ev => this.#onClick(ev));
      // A11Y1: Enter / Space use a focused pill; Escape closes the HUD.
      this.element.addEventListener("keydown", ev => {
        if ( ev.key === "Escape" ) { ev.stopPropagation(); return this.hide(); }
        const pill = ev.target.closest?.(".pill-main");
        if ( pill && activates(ev) ) { ev.preventDefault(); pill.click(); }
      });
      document.body.append(this.element);
      // HUDFIX: the smart hotbar moves by its grip and widens by its right edge.
      this.element.addEventListener("pointerdown", ev => this.#startHotbarDrag(ev));
      this.element.addEventListener("pointerdown", ev => this.#startVitalsDrag(ev));
      this.element.addEventListener("dblclick", ev => {
        if ( ev.target.closest?.('[data-drag="fan"]') && !ev.target.closest("button") ) {
          const sizes = { ...setting("radialPanelSizes", {}) };
          delete sizes.fan;
          this.element.querySelector(".hud-fan-vitals")?.removeAttribute("style");
          return void Promise.all([G().settings?.set("n5e", "radialPanelSizes", sizes), G().settings?.set("n5e", "fanVitalsPosition", {})]).then(() => this.render());
        }
        if ( !ev.target.closest?.('[data-drag="move"]') ) return;
        this.#hotbarDraft = null;
        G().settings?.set("n5e", "hotbarPlacement", {})?.then?.(() => this.render());
      });
      // HUDFIX: before a corner drag, lift the list's height cap; after it, keep the sizes and re-place.
      this.element.addEventListener("pointerdown", ev => {
        const panel = ev.target.closest?.(".hud-radial-list, .hud-radial-vitals, .hud-fan-vitals");
        if ( !panel ) return;
        const box = panel.getBoundingClientRect();
        if ( box.right - ev.clientX > 18 || box.bottom - ev.clientY > 18 ) return;
        panel.style.height = `${panel.offsetHeight}px`;
        panel.style.maxHeight = "none";
        window.addEventListener("pointerup", () => { this.#rememberSizes(); this.place(); }, { once: true });
      });
    }
    this.#rememberSizes();
    this.element.innerHTML = html;
    this.#applyGlassAccent(vm.design);
    this.place();
  }

  /** The radial sits on the token's centre on screen (re-placed when the map pans or the token moves). */
  place() {
    const bar = this.element?.querySelector(".n5e-token-hud.layout-hotbar");
    if ( bar ) return this.#placeHotbar(bar);
    const fan = this.element?.querySelector(".hud-fan-vitals");
    if ( fan ) return this.#placeFanVitals(fan);
    const root = this.element?.querySelector(".n5e-token-hud.layout-radial");
    const token = this.token;
    if ( !root || !token ) return;
    const c = globalThis.canvas;
    const point = c?.clientCoordinatesFromCanvas?.(token.center) ?? c?.stage?.worldTransform?.apply?.(token.center);
    if ( !point ) return;
    root.style.left = `${Math.round(point.x)}px`;
    root.style.top = `${Math.round(point.y)}px`;
    this.#placePanels(root, point);
  }

  /** The hotbar's place and width while being dragged (null when not). */
  #hotbarDraft = null;

  #placeHotbar(bar) {
    const saved = this.#hotbarDraft ?? setting("hotbarPlacement", {});
    const view = { winW: window.innerWidth, winH: window.innerHeight };
    const { width } = hotbarPlacement(saved, view);
    if ( width ) bar.style.width = `${width}px`;
    const at = hotbarPlacement(saved, { ...view, height: bar.offsetHeight });
    if ( at.left != null ) bar.style.left = `${at.left}px`;
    if ( at.bottom != null ) bar.style.bottom = `${at.bottom}px`;
  }

  #startHotbarDrag(event) {
    const mode = event.target.closest?.("[data-drag]")?.dataset.drag;
    const bar = this.element?.querySelector(".n5e-token-hud.layout-hotbar");
    if ( !mode || !bar || event.button !== 0 ) return;
    event.preventDefault();
    const box = bar.getBoundingClientRect();
    const start = { x: event.clientX, y: event.clientY };
    const from = { left: box.left, bottom: window.innerHeight - box.bottom, width: box.width };
    const saved = setting("hotbarPlacement", {});
    let moved = false;
    const move = ev => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
      if ( !moved && Math.abs(dx) < 3 && Math.abs(dy) < 3 ) return;
      moved = true;
      this.#hotbarDraft = mode === "width" ? { ...saved, left: from.left, width: from.width + dx }
        : { ...saved, left: from.left + dx, bottom: from.bottom - dy };
      this.place();
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      const draft = this.#hotbarDraft;
      if ( !moved || !draft ) return;
      G().settings?.set("n5e", "hotbarPlacement", draft)?.then?.(() => { this.#hotbarDraft = null; });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  /** The scroll fan's stats panel: the player's size and, once dragged, its own spot on screen. */
  #fanDraft = null;

  #placeFanVitals(panel) {
    const size = setting("radialPanelSizes", {}).fan;
    if ( size?.w ) panel.style.width = `${size.w}px`;
    if ( size?.h ) panel.style.height = `${size.h}px`;
    const at = this.#fanDraft ?? setting("fanVitalsPosition", {});
    if ( !Number.isFinite(at.left) || !Number.isFinite(at.top) ) return;
    panel.style.position = "fixed";
    panel.style.left = `${Math.round(Math.max(4, Math.min(at.left, window.innerWidth - panel.offsetWidth - 4)))}px`;
    panel.style.top = `${Math.round(Math.max(4, Math.min(at.top, window.innerHeight - panel.offsetHeight - 4)))}px`;
  }

  #startVitalsDrag(event) {
    if ( event.button !== 0 || !event.target.closest?.('[data-drag="fan"]') || event.target.closest("button") ) return;
    const panel = this.element?.querySelector(".hud-fan-vitals");
    if ( !panel ) return;
    event.preventDefault();
    const box = panel.getBoundingClientRect();
    const start = { x: event.clientX, y: event.clientY };
    let moved = false;
    const move = ev => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
      if ( !moved && Math.abs(dx) < 3 && Math.abs(dy) < 3 ) return;
      moved = true;
      this.#fanDraft = { left: box.left + dx, top: box.top + dy };
      this.place();
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      const draft = this.#fanDraft;
      if ( !moved || !draft ) return;
      G().settings?.set("n5e", "fanVitalsPosition", draft)?.then?.(() => { this.#fanDraft = null; });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  /** Save the sizes a player dragged the radial panels to. */
  #rememberSizes() {
    const saved = { ...setting("radialPanelSizes", {}) };
    let changed = false;
    for ( const [key, selector] of [["list", ".hud-radial-list"], ["vitals", ".hud-radial-vitals"], ["fan", ".hud-fan-vitals"]] ) {
      const el = this.element?.querySelector(selector);
      const w = parseInt(el?.style.width, 10), h = parseInt(el?.style.height, 10);
      if ( !(w || h) ) continue;
      const next = { w: w || saved[key]?.w, h: h || saved[key]?.h };
      if ( next.w === saved[key]?.w && next.h === saved[key]?.h ) continue;
      saved[key] = next;
      changed = true;
    }
    if ( changed ) G().settings?.set("n5e", "radialPanelSizes", saved)?.catch?.(() => null);
  }

  /** HUDFIX1: keep the radial's stats panel and action list on screen and off each other. */
  #placePanels(root, point) {
    const vitals = root.querySelector(".hud-radial-vitals"), list = root.querySelector(".hud-radial-list");
    if ( !vitals || !list ) return;
    const sizes = setting("radialPanelSizes", {});
    for ( const [el, size_] of [[list, sizes.list], [vitals, sizes.vitals]] ) {
      if ( size_?.w ) el.style.width = `${size_.w}px`;
      if ( size_?.h ) el.style.height = `${size_.h}px`;
      el.style.maxHeight = size_?.h ? "none" : "";
    }
    const size = el => ({ w: el.offsetWidth, h: el.offsetHeight });
    const v = size(vitals), l = size(list);
    if ( !v.w || !l.w ) return;
    const rectOf = id => document.getElementById(id)?.getBoundingClientRect?.();
    const controls = rectOf("scene-controls"), sidebar = rectOf("sidebar");
    const view = {
      left: (controls?.width ? controls.right : 0) + 8,
      top: 8,
      right: (sidebar?.width && sidebar.left > 0 ? sidebar.left : window.innerWidth) - 8,
      bottom: window.innerHeight - 8
    };
    const at = radialPanelLayout({ token: point, vitals: v, list: l, view });
    const put = (el, p) => {
      el.style.right = "auto";
      el.style.left = `${p.left - Math.round(point.x)}px`;
      el.style.top = `${p.top - Math.round(point.y)}px`;
    };
    put(vitals, at.vitals);
    put(list, at.list);
    if ( at.list.maxHeight ) list.style.maxHeight = `${at.list.maxHeight}px`;
  }

  /** The Glass design's accent and blur are each user's settings (as character-designs.mjs applies them). */
  #applyGlassAccent(design) {
    const root = this.element?.querySelector(".n5e-token-hud");
    if ( !root || design !== "glass" ) return;
    let accent = String(setting("glassAccent", "#E07A3A") || "#E07A3A");
    if ( !/^#[0-9a-f]{6}$/i.test(accent) ) accent = "#E07A3A";
    const [r, g, b] = [1, 3, 5].map(i => parseInt(accent.slice(i, i + 2), 16));
    root.style.setProperty("--n5e-accent", accent);
    root.style.setProperty("--n5e-accent-soft", `rgba(${r}, ${g}, ${b}, .20)`);
    root.classList.toggle("no-blur", setting("glassBlur", true) === false);
  }

  async #onClick(event) {
    const target = event.target.closest("[data-action]");
    const actor = this.actor;
    if ( !target || !actor ) return;
    event.preventDefault();
    const action = target.dataset.action;
    try {
      switch ( action ) {
        case "useItem": case "useAction": return await runPill(actor, target, event);
        case "toggleEconomy": {
          const used = !!actor.getFlag("n5e", "economy")?.[target.dataset.key];
          return await actor.update({ [`flags.n5e.economy.${target.dataset.key}`]: !used });
        }
        case "hudTab": this.ui.tab = target.dataset.group ?? target.dataset.tab; this.ui.page = 0; return this.render();
        case "hudCost": this.ui.cost = target.dataset.cost; this.ui.page = 0; return this.render();
        case "hudPage": this.ui.page = Number(target.dataset.page) || 0; return this.render();
        case "hudSheet": return actor.sheet.render(true);
        case "hudQuickRef": return (await import("./quick-ref.mjs")).default.open(actor);
        case "hudEffects": return (await import("./effects-panel.mjs")).default.toggle(actor);
        case "hudReport": return (await import("./report-form.mjs")).default.open(`Token HUD: ${actor.name} (${actor.uuid})`);
        case "hudClose": return this.hide();
        case "hudEndTurn": return target.disabled ? undefined : await G().combat?.nextTurn();
      }
    } catch (error) {
      console.error("n5e | token HUD", error);
      globalThis.ui?.notifications?.warn(error.message);
    }
  }
}

export const tokenActionHud = new TokenActionHud();

/** The N5e button on the token's right-click HUD. */
function addTokenHudButton(app, html) {
  const token = app.object;
  if ( !hudEligible(token) ) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const col = root?.querySelector(".col.left");
  if ( !col || col.querySelector(".n5e-hud-toggle") ) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "control-icon n5e-hud-toggle";
  const open = tokenActionHud.element && tokenActionHud.tokenId === token.id;
  button.classList.toggle("active", !!open);
  button.dataset.tooltip = open ? "Close the N5e action HUD" : "Open the N5e action HUD";
  button.setAttribute("aria-label", button.dataset.tooltip);
  button.innerHTML = '<i class="fa-solid fa-hand-sparkles"></i>';
  button.addEventListener("click", ev => {
    ev.preventDefault();
    ev.stopPropagation();
    tokenActionHud.toggle(token);
    app.close?.();
  });
  col.append(button);
}

/** COMBO1c EFFP1: an effects-panel button on Foundry's token HUD (left column). */
function addEffectsPanelButton(app, html) {
  const token = app.object;
  if ( !token?.actor?.isOwner ) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const col = root?.querySelector(".col.left");
  if ( !col || col.querySelector(".n5e-effects-toggle") ) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "control-icon n5e-effects-toggle";
  button.dataset.tooltip = "N5e effects panel";
  button.setAttribute("aria-label", "Open the N5e effects panel");
  button.innerHTML = '<i class="fa-solid fa-wand-sparkles"></i>';
  button.addEventListener("click", ev => {
    ev.preventDefault();
    ev.stopPropagation();
    void import("./effects-panel.mjs").then(m => m.default.toggle(token.actor));
  });
  col.append(button);
}

/** Show, hide or re-draw after a change. */
function sync() {
  const hud = tokenActionHud;
  const controlled = globalThis.canvas?.tokens?.controlled ?? [];
  const auto = controlled.find(t => autoShows(t));
  if ( hud.pinned ) {
    if ( !hud.token ) hud.hide();
    else hud.refresh();
    return;
  }
  if ( auto ) return hud.show(auto);
  if ( hud.element ) hud.hide();
}

/** The macro bar setting as a body class (styles/token-hud.css). */
export function applyMacroBar() {
  const body = globalThis.document?.body;
  if ( !body?.classList ) return;
  const choice = setting("macroBar", "above");
  for ( const key of ["over", "hidden"] ) body.classList.toggle(`n5e-macrobar-${key}`, choice === key);
}

export function registerTokenHud() {
  applyMacroBar();
  Hooks.once("ready", applyMacroBar);
  Hooks.on("n5e.macroBarSetting", applyMacroBar);
  Hooks.on("renderTokenHUD", addTokenHudButton);
  Hooks.on("renderTokenHUD", addEffectsPanelButton);
  Hooks.on("controlToken", () => sync());
  for ( const hook of ["combatStart", "updateCombat", "deleteCombat", "createCombatant", "deleteCombatant"] ) Hooks.on(hook, () => sync());
  Hooks.on("canvasReady", () => { tokenActionHud.hide(); sync(); });
  Hooks.on("canvasPan", () => tokenActionHud.place());
  globalThis.window?.addEventListener?.("resize", () => tokenActionHud.place());
  Hooks.on("refreshToken", token => { if ( token.id === tokenActionHud.tokenId ) tokenActionHud.place(); });
  Hooks.on("deleteToken", doc => { if ( doc.id === tokenActionHud.tokenId ) tokenActionHud.hide(); });
  const mine = doc => {
    const actor = tokenActionHud.actor;
    if ( !actor || !tokenActionHud.element ) return;
    const owner = doc?.documentName === "Actor" ? doc : doc?.parent;
    if ( owner === actor || owner?.uuid === actor.uuid ) tokenActionHud.refresh();
  };
  for ( const hook of ["updateActor", "createItem", "updateItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) Hooks.on(hook, mine);
  Hooks.on("n5e.tokenHudSetting", () => sync());
  Hooks.on("updateSetting", s => { if ( String(s.key).startsWith("n5e.glass") ) tokenActionHud.refresh(); });
}
