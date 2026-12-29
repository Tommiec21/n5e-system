/**
 * World settings. Every optional/table rule (config/rules.mjs) is a world setting, edited in one
 * "N5e Rules" panel that everyone can open (only the GM can change it). Plus the migration marker.
 *
 * To add a rule toggle: add an entry to `rules` in module/config/rules.mjs (group, type, default,
 * label, hint). It is registered here automatically, appears in the panel, and code reads it with
 * rule("key") from module/rules-settings.mjs. No other wiring is needed.
 */
import { rules } from "./config/rules.mjs";
import { registerMigrationSetting } from "./migration/runner.mjs";
import RulesConfig from "./applications/settings/rules-config.mjs";
import AutomationRecovery from "./applications/gm/automation-recovery.mjs";
import ChatAppearanceConfig from "./applications/settings/chat-appearance.mjs";
import JournalDesk from "./applications/gm/journal-desk.mjs";
import { applyChatAppearance } from "./workflow/chat-appearance.mjs";
import LimitsConfig from "./applications/settings/limits-config.mjs";
import AbilityGenerationConfig from "./applications/settings/ability-generation.mjs";
import { DEFAULT_CONFIG as ABILITY_GENERATION_DEFAULT } from "./rules/ability-generation.mjs";

/**
 * Called at init: one hidden world setting per rule in config/rules.mjs (edited through the N5e Rules
 * panel, registered here as a settings menu), plus the migration version setting.
 */
export function registerSettings() {
  game.settings.registerMenu("n5e", "journalDesk", { name: "N5e Journal Desk", label: "Open Journal Desk",
    hint: "Write and organize campaigns, missions, characters and ideas.", icon: "fa-solid fa-book-open", type: JournalDesk, restricted: true });
  // Per user (King Q-R1): skip the roll dialog. Off by default; visible in Configure Settings.
  game.settings.register("n5e", "rollWithoutDialog", {
    name: "N5E.Settings.rollWithoutDialog.Name", scope: "client", config: true, type: Boolean, default: false,
    hint: "N5E.Settings.rollWithoutDialog.Hint"
  });
  // NPCUI1: each user's NPC sheet toggles (the jutsu color key, hidden disciplines).
  // LEFT1 P3 (SHEETS1 leftovers): the Glass design's accent color and blur, per user.
  game.settings.register("n5e", "glassAccent", {
    name: "N5E.Settings.glassAccent.Name", hint: "N5E.Settings.glassAccent.Hint",
    scope: "client", config: true, type: new foundry.data.fields.ColorField({ initial: "#E07A3A" }), default: "#E07A3A",
    onChange: () => Object.values(ui.windows ?? {}).forEach(w => w.options?.classes?.includes?.("n5e-design-glass") && w.render?.())
  });
  game.settings.register("n5e", "glassBlur", {
    name: "N5E.Settings.glassBlur.Name", hint: "N5E.Settings.glassBlur.Hint",
    scope: "client", config: true, type: Boolean, default: true,
    onChange: () => Object.values(ui.windows ?? {}).forEach(w => w.options?.classes?.includes?.("n5e-design-glass") && w.render?.())
  });
  // LEFT1 P1: each user's Combat tab color key (shown by default).
  game.settings.register("n5e", "combatColorKey", { scope: "client", config: false, type: Boolean, default: true });
  game.settings.register("n5e", "npcSheetView", { scope: "client", config: false, type: Object, default: { legend: true, hidden: [] } });
  game.settings.register("n5e", "effectMacroApprovals", { scope: "world", config: false, type: Object, default: {} });
  // AMP1b: the Amp audit's "not an Amp" list (item uuids the GM dismissed).
  game.settings.register("n5e", "ampAuditDismissed", { scope: "world", config: false, type: Array, default: [] });
  game.settings.registerMenu("n5e", "automationRecovery", { name: "N5E.Settings.automationRecovery.Name", label: "N5E.Settings.automationRecovery.Label",
    hint: "N5E.Settings.automationRecovery.Hint", icon: "fa-solid fa-clock-rotate-left", type: AutomationRecovery, restricted: true });
  game.settings.register("n5e", "requestReceipts", {
    scope: "world", config: false, type: Object, default: { version: 1, epoch: 1, entries: [] }
  });
  for ( const [key, r] of Object.entries(rules) ) {
    game.settings.register("n5e", key, {
      name: r.label,
      hint: r.hint ?? "",
      scope: "world",
      // Hidden from Foundry's default settings list: the N5e Rules panel shows them grouped instead.
      config: false,
      type: r.type === "number" ? Number : r.type === "choice" || r.type === "text" ? String : Boolean,
      choices: r.type === "choice" ? r.choices : undefined,
      default: r.default,
      requiresReload: false,
      // Rules change what sheets show (trackers, penalties): redraw open actor sheets.
      onChange: () => Object.values(ui.windows ?? {}).forEach(w => w.actor && w.render?.())
    });
  }
  // The "N5e Rules" button in Configure Settings. restricted: false lets players open it read-only
  // (the panel refuses to save for non-GMs).
  game.settings.registerMenu("n5e", "rulesConfig", {
    name: "N5E.Settings.rulesConfig.Name",
    label: "N5E.Settings.rulesConfig.Label",
    hint: "N5E.Settings.rulesConfig.Hint",
    icon: "fa-solid fa-scroll",
    type: RulesConfig,
    restricted: false
  });
  // HUD1 (King 2026-12-24): the token action HUD, each user's own choice.
  game.settings.register("n5e", "tokenHudLayout", { name: "N5E.Settings.tokenHudLayout.Name", scope: "client", config: true, type: String, default: "radial",
    hint: "N5E.Settings.tokenHudLayout.Hint",
    choices: { bar: "Command bar (bottom)", radial: "Hand-sign radial (around the token)", hotbar: "Smart hotbar (bottom, numbered slots)", fan: "Scroll fan (bottom, cards)", strip: "Dossier strip (top)" },
    onChange: () => Hooks.callAll("n5e.tokenHudSetting") });
  game.settings.register("n5e", "tokenHudInCombat", { name: "N5E.Settings.tokenHudInCombat.Name", scope: "client", config: true, type: Boolean, default: true,
    hint: "N5E.Settings.tokenHudInCombat.Hint",
    onChange: () => Hooks.callAll("n5e.tokenHudSetting") });
  // HUDFIX (King 2026-12-29): Foundry's macro bar, so the HUD can use the bottom of the screen.
  game.settings.register("n5e", "macroBar", { name: "N5E.Settings.macroBar.Name", scope: "client", config: true, type: String, default: "above",
    hint: "N5E.Settings.macroBar.Hint",
    choices: { above: "Show it (bottom HUDs sit above it)", over: "Show it (bottom HUDs sit over it)", hidden: "Hide it" },
    onChange: () => Hooks.callAll("n5e.macroBarSetting") });
  // HUDFIX: the radial HUD panels' dragged sizes.
  game.settings.register("n5e", "radialPanelSizes", { scope: "client", config: false, type: Object, default: {} });
  // HUDFIX: where the smart hotbar was dragged, and how wide.
  game.settings.register("n5e", "hotbarPlacement", { scope: "client", config: false, type: Object, default: {} });
  // HUDFIX: where the scroll fan's stats panel was dragged.
  game.settings.register("n5e", "fanVitalsPosition", { scope: "client", config: false, type: Object, default: {} });
  // COMBO1c EFFP1: where the effects panel was left.
  game.settings.register("n5e", "effectsPanelPosition", { scope: "client", config: false, type: Object, default: {} });
  // SMALL1 AURA2 and FX1: client display options.
  game.settings.register("n5e", "showAuraRings", { name: "N5E.Settings.showAuraRings.Name", scope: "client", config: true, type: Boolean, default: true,
    hint: "N5E.Settings.showAuraRings.Hint",
    onChange: () => Hooks.callAll("n5e.auraRingsSetting") });
  game.settings.register("n5e", "diceSoNiceDisciplines", { name: "N5E.Settings.diceSoNiceDisciplines.Name", scope: "client", config: true, type: Boolean, default: true,
    hint: "N5E.Settings.diceSoNiceDisciplines.Hint" });
  game.settings.register("n5e", "sequencerJutsu", { name: "N5E.Settings.sequencerJutsu.Name", scope: "client", config: true, type: Boolean, default: true,
    hint: "N5E.Settings.sequencerJutsu.Hint" });
  // REACT1: the pre-REACT1 "Reaction decision windows" switch, kept hidden so worlds that had it on
  // move to Reaction mode "hit and damage windows" (workflow/reaction-prompts.mjs, on ready).
  game.settings.register("n5e", "reactionWindows", { scope: "world", config: false, type: Boolean, default: false });
  // King 2026-11-21: when each class, subclass and clan limit comes back (rules/recovery-overrides.mjs).
  game.settings.register("n5e", "limitRecovery", { scope: "world", config: false, type: Object, default: {},
    onChange: async () => {
      (await import("./workflow/amp-cards.mjs")).refreshAmpLimits();
      for ( const a of game.actors ?? [] ) { a.reset?.(); a.sheet?.rendered && a.sheet.render(); }
    } });
  game.settings.registerMenu("n5e", "limitsConfig", {
    name: "N5E.Settings.limitsConfig.Name",
    label: "N5E.Settings.limitsConfig.Label",
    hint: "N5E.Settings.limitsConfig.Hint",
    icon: "fa-solid fa-hourglass-half",
    type: LimitsConfig,
    restricted: false
  });
  // CHATUI1 (King 2026-11-16): chat font sizes and fonts. The GM's world setting is everyone's
  // default; each user may turn on their own copy (King Q-F1: both).
  game.settings.register("n5e", "chatAppearance", { scope: "world", config: false, type: Object, default: {}, onChange: () => applyChatAppearance() });
  game.settings.register("n5e", "chatAppearanceMine", { scope: "client", config: false, type: Object, default: {}, onChange: () => applyChatAppearance() });
  // CREATE1 C1 (King Q-C1): the starting ability score methods players can pick from.
  game.settings.register("n5e", "abilityGenerationConfig", { scope: "world", config: false, type: Object, default: structuredClone(ABILITY_GENERATION_DEFAULT) });
  game.settings.registerMenu("n5e", "abilityGenerationMenu", {
    name: "N5E.Settings.abilityGenerationMenu.Name",
    label: "N5E.Settings.abilityGenerationMenu.Label",
    hint: "N5E.Settings.abilityGenerationMenu.Hint",
    icon: "fa-solid fa-dice-d20",
    type: AbilityGenerationConfig,
    restricted: true
  });
  game.settings.registerMenu("n5e", "chatAppearanceConfig", {
    name: "N5E.Settings.chatAppearanceConfig.Name",
    label: "N5E.Settings.chatAppearanceConfig.Label",
    hint: "N5E.Settings.chatAppearanceConfig.Hint",
    icon: "fa-solid fa-font",
    type: ChatAppearanceConfig,
    restricted: false
  });
  registerMigrationSetting();
}
