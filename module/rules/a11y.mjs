/**
 * A11Y1 (COMBO1d): keyboard rules, pure. The keybinding list (Foundry's Configure Controls shows these under
 * N5e), the hotbar slot a digit key means, and the next HUD tab.
 */

/** [action, name key (lang/en.json), default keys]. Every default can be changed or cleared in Configure Controls. */
export const KEYBINDINGS = [
  ["toggleHud", "N5E.Keybindings.toggleHud", [{ key: "KeyH", modifiers: ["Shift"] }]],
  ["quickReference", "N5E.Keybindings.quickReference", [{ key: "KeyQ", modifiers: ["Shift"] }]],
  ["effectsPanel", "N5E.Keybindings.effectsPanel", [{ key: "KeyE", modifiers: ["Shift"] }]],
  ["endTurn", "N5E.Keybindings.endTurn", [{ key: "KeyN", modifiers: ["Shift"] }]],
  ["nextTab", "N5E.Keybindings.nextTab", [{ key: "BracketRight" }]],
  ["previousTab", "N5E.Keybindings.previousTab", [{ key: "BracketLeft" }]]
];

/** Hotbar slot keys: Digit1..Digit9, then Digit0 for slot 10. */
export const SLOT_KEYS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0"];

/** The slot index (0–9) a key code means, or -1. */
export function slotIndex(code) {
  return SLOT_KEYS.indexOf(code);
}

/** The key after (dir 1) or before (dir -1) the current one, wrapping around. */
export function stepKey(keys, current, dir = 1) {
  if ( !keys.length ) return null;
  const i = keys.indexOf(current);
  const from = i < 0 ? (dir > 0 ? -1 : 0) : i;
  return keys[(from + dir + keys.length) % keys.length];
}

/** Enter or Space on a focused control acts like a click. */
export function activates(event) {
  return event?.key === "Enter" || event?.key === " " || event?.key === "Spacebar";
}
