/**
 * A11Y1 keybindings (COMBO1d), registered at init. Shown in Foundry's Configure Controls under N5e.
 * Hotbar slots 1–0 (King 2026-12-28: "Do 1-0") run the N5e action HUD's hotbar slot while that hotbar is
 * showing; otherwise the key falls through to Foundry's macro bar.
 */
import { KEYBINDINGS, SLOT_KEYS, stepKey } from "../rules/a11y.mjs";

const G = () => globalThis.game;

async function hud() { return (await import("./token-hud.mjs")).tokenActionHud; }

/** The token to act for: the controlled one you own, else your character's first token on the scene. */
function myToken() {
  const controlled = globalThis.canvas?.tokens?.controlled?.find(t => t.actor?.isOwner);
  return controlled ?? G().user?.character?.getActiveTokens?.()?.[0] ?? null;
}

const HANDLERS = {
  async toggleHud() {
    const token = myToken();
    if ( token ) (await hud()).toggle(token);
  },
  async quickReference() {
    const actor = myToken()?.actor ?? G().user?.character;
    if ( actor ) (await import("./quick-ref.mjs")).default.open(actor);
  },
  async effectsPanel() {
    (await import("./effects-panel.mjs")).default.toggle(myToken()?.actor ?? null);
  },
  async endTurn() {
    const combat = G().combat;
    const actor = combat?.combatant?.actor;
    if ( combat?.started && actor?.isOwner ) await combat.nextTurn();
  },
  async nextTab() { (await hud()).stepTab(1); },
  async previousTab() { (await hud()).stepTab(-1); }
};

export function registerKeybindings() {
  const kb = G().keybindings;
  if ( !kb?.register ) return;
  for ( const [action, name, editable] of KEYBINDINGS ) {
    kb.register("n5e", action, { name, editable, restricted: false,
      onDown: () => { void HANDLERS[action]?.(); return true; } });
  }
  SLOT_KEYS.forEach((key, index) => {
    kb.register("n5e", `hotbarSlot${(index + 1) % 10}`, {
      name: `Action HUD hotbar slot ${(index + 1) % 10}`,
      hint: "Uses that slot while the N5e action HUD hotbar is showing; otherwise Foundry's macro bar gets the key.",
      editable: [{ key }],
      precedence: globalThis.CONST?.KEYBINDING_PRECEDENCE?.PRIORITY ?? 0,
      onDown: () => slotDown(index)
    });
  });
}

/** True (key used) only when the HUD hotbar is showing and has that slot. */
function slotDown(index) {
  const element = document.getElementById("n5e-token-hud");
  const slot = element?.querySelectorAll(".layout-hotbar .hud-hb-slots .hud-tile .pill-main")?.[index];
  if ( !slot ) return false;
  slot.click();
  return true;
}

export { stepKey };
