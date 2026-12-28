/**
 * POST1 (SMALL1): "+ Bonus" on a d20 roll card and on an action card's attack and save tiles. Asks for the
 * bonus (a number or dice, and what it is), then posts a new roll message: the same d20, the old total plus
 * the bonus, the outcome against the same DC, the bonus in the breakdown. It replaces the original on its
 * action card (flags.n5e.roll.rerollOf), as a Will of Fire reroll does. The roller's owner or a GM.
 */
import { parseBonus, bonusAfterRoll, outcomeLine } from "../rules/post-bonus.mjs";
import { createN5eRoll } from "../dice/n5e-roll.mjs";
import { esc, signed, breakdownTooltip } from "../view-models/common.mjs";
import { callHook } from "../hooks.mjs";

/** Ask for a bonus and add it. */
export async function promptBonus(message) {
  const data = message?.getFlag?.("n5e", "roll");
  if ( !data || data.total == null ) return ui.notifications.info("Only a d20 roll can take a bonus after the roll.");
  const actor = data.actorUuid ? await fromUuid(data.actorUuid) : null;
  if ( !(actor?.isOwner || game.user.isGM) ) return ui.notifications.warn("Only the roller's owner or the GM can add a bonus.");
  const content = `<div class="n5e-post-bonus">
    <label>Bonus <input type="text" name="formula" placeholder="2, -1 or 1d4" autofocus></label>
    <label>What it is <input type="text" name="label" placeholder="Bless, a forgotten feature..."></label></div>`;
  const result = await foundry.applications.api.DialogV2.prompt({
    window: { title: `Add a bonus: ${data.label ?? "roll"}` }, content, rejectClose: false,
    ok: { label: "Add", callback: (event, button) => ({ formula: button.form.elements.formula.value, label: button.form.elements.label.value }) }
  });
  if ( !result ) return null;
  const formula = parseBonus(result.formula);
  if ( !formula ) return ui.notifications.warn("Type a number or dice, such as 2, -1 or 1d4.");
  return addBonusAfterRoll(message, { formula, label: result.label });
}

/** Post the roll with the bonus added (it replaces the original on its card). */
export async function addBonusAfterRoll(message, { formula, label = "" }) {
  const data = message.getFlag("n5e", "roll");
  const actor = data?.actorUuid ? await fromUuid(data.actorUuid) : null;
  const extra = await createN5eRoll(formula).evaluate();
  const next = bonusAfterRoll(data, { value: extra.total, label, formula });
  const roll = await createN5eRoll(`${data.total} + ${extra.total}`).evaluate();
  const line = outcomeLine(next);
  const ChatMessageCls = CONFIG.ChatMessage.documentClass;
  const tip = breakdownTooltip(next.breakdown);
  const posted = await roll.toMessage({
    speaker: actor ? ChatMessageCls.getSpeaker({ actor }) : message.speaker,
    flavor: `<div class="n5e-roll-card"><header><b>${esc(data.label ?? "Roll")}</b><span class="mode">Bonus after the roll</span>
      <span class="bonus"${tip ? ` data-tooltip-html="${esc(tip)}"` : ""}>${signed(next.bonus)}</span></header>
      <div class="note">${esc(label || "Bonus")} ${esc(formula)}${/d/.test(formula) ? ` (rolled ${extra.total})` : ""}: ${data.total} → ${next.total}.</div>
      ${line ? `<div class="note n5e-dc">${esc(line)}</div>` : ""}
      ${tip ? `<details class="n5e-roll-breakdown"><summary>Roll breakdown</summary>${tip}</details>` : ""}</div>`,
    flags: { n5e: { roll: { ...next, rerollOf: message.id, ...(message.flags?.n5e?.card ? { source: message.id } : {}) } } }
  });
  callHook("n5e.bonusAdded", posted, message, { value: extra.total, label: label || "Bonus", formula });
  return posted;
}
