/**
 * DMG2 reroll damage (King 2026-12-29: anyone who rolled it, and the GM). A button on a damage card rolls every
 * part again; the new card replaces the old one on the action card (as Will of Fire rerolls do) and the old card
 * says it was rerolled. Damage already applied from the old card stays applied (Undo it first if needed).
 */
import { rerolledInstances } from "../rules/damage-alteration.mjs";
import { damageRollTrace } from "../rules/damage-trace.mjs";

/** May this user reroll this damage card? */
export const canRerollDamage = (message, user = globalThis.game?.user) => !!message?.flags?.n5e?.damage?.reroll?.length
  && !message.flags.n5e.damage.rerolledBy && (user?.isGM || message.author?.id === user?.id);

export function rerollButton(message) {
  return canRerollDamage(message) ? `<button type="button" class="n5e-damage-reroll" data-n5e-damage-reroll="${message.id}"><i class="fa-solid fa-rotate" aria-hidden="true"></i> Reroll damage</button>` : "";
}

/** Add the button to a rendered damage card. */
export function addRerollButton(message, html) {
  if ( !canRerollDamage(message) || html.querySelector("[data-n5e-damage-reroll]") ) return;
  (html.querySelector(".n5e-roll-card.damage") ?? html.querySelector(".message-content"))?.insertAdjacentHTML("beforeend", rerollButton(message));
}

export async function rerollDamage(message) {
  if ( !canRerollDamage(message) ) return null;
  const data = message.flags.n5e.damage;
  const rolls = [];
  for ( const p of data.reroll ) rolls.push(await new Roll(p.formula).evaluate());
  const instances = rerolledInstances(data.reroll, rolls.map(r => r.total));
  const total = instances.reduce((t, i) => t + i.amount, 0);
  const rollTrace = { ...damageRollTrace(rolls, instances, data.reroll.map(p => ({ formula: p.formula, normalFormula: p.formula }))), critical: !!data.crit };
  const ChatMessageCls = CONFIG.ChatMessage.documentClass;
  const created = await ChatMessageCls.create({ speaker: message.speaker, rolls,
    content: `<div class="n5e-roll-card damage"><header><b>${data.crit ? "Critical damage" : "Damage"} (rerolled)</b><span class="bonus">${total}</span></header>
      <div class="note">Rerolled: was ${data.total}, now ${total}.</div>${message.content.match(/<div class="n5e-apply[\s\S]*<\/div>/)?.[0] ?? ""}</div>`,
    flags: { n5e: { damage: { ...data, instances, total, rollTrace, rerollOf: message.id }, actorUuid: message.flags.n5e.actorUuid ?? null } } });
  await message.update({ "flags.n5e.damage.rerolledBy": created.id });
  return created;
}

/** Called once (init). */
export function registerDamageReroll() {
  Hooks.on("renderChatMessageHTML", (message, html) => { try { addRerollButton(message, html); } catch (error) { console.warn("n5e | reroll damage", error); } });
  document.addEventListener("click", event => {
    const button = event.target?.closest?.("[data-n5e-damage-reroll]");
    if ( !button ) return;
    event.preventDefault();
    event.stopPropagation();
    const message = globalThis.game?.messages?.get(button.dataset.n5eDamageReroll);
    if ( message ) void rerollDamage(message);
  }, true);
}
