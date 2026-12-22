/**
 * REACT1 target reaction prompts, Foundry side (King 2026-12-22, docs/REACT1_SPEC.md). Rules:
 * rules/reaction-prompts.mjs.
 *
 *   Who answers   A target's active player owners; with none connected (NPCs, absent players) the
 *                 active GM. Each user gets one prompt per card for all the targets they answer for
 *                 (King Q-R1: the GM gets one prompt for the whole batch of NPCs).
 *   Recording     The card's author or a GM writes the answer into flags.n5e.card.react; anyone else
 *                 sends it to the active GM as a "reactPrompt" owner intent (checked: they may change
 *                 the target, and the answer is allowed now).
 *   Card          A target that hasn't answered shows "Waiting …" with no results or Apply; each
 *                 target resolves as soon as it answers (King Q-R3), in the same card.
 */
import { rule } from "../rules-settings.mjs";
import { reactionPromptsOn, promptState, answerEntry, promptKey, promptText, nextTimeout } from "../rules/reaction-prompts.mjs";
import { canModify } from "../automation/authority.mjs";
import { esc } from "../view-models/common.mjs";

const G = () => globalThis.game;
const activeGM = () => !!G()?.users?.activeGM?.isSelf;
const actorOf = uuid => globalThis.fromUuidSync?.(uuid) ?? null;

/** Active player owners of a creature (null: none connected, so the GM answers). */
function playerAnswerers(actor) {
  const users = (G()?.users ?? []).filter(u => !u.isGM && u.active && actor?.testUserPermission?.(u, "OWNER"));
  return users.length ? users : null;
}

/** Does this user answer the prompt for this creature? */
export function answersFor(actor) {
  if ( !actor ) return activeGM();
  const players = playerAnswerers(actor);
  return players ? players.some(u => u.id === G().user.id) : activeGM();
}

/** Who the card is waiting for ("Kai", "the GM"). */
export function answererName(actor) {
  const players = actor ? playerAnswerers(actor) : null;
  return players ? players.map(u => u.name).join(", ") : "the GM";
}

/** The card's forced saves, from its own Save buttons: [{ability label, dc}]. */
function cardSaves(message) {
  const doc = new DOMParser().parseFromString(message.content ?? "", "text/html");
  const abilities = globalThis.CONFIG?.N5E?.abilities ?? {};
  return [...doc.querySelectorAll('[data-n5e-act="save"]')].map(b => ({ ability: abilities[b.dataset.ability]?.label ?? b.dataset.ability, dc: b.dataset.dc }));
}

/** The prompt lines for a card, for `count` creatures. */
export function cardPromptText(message, count = 1) {
  const card = message.flags.n5e.card;
  return promptText({ actorName: actorOf(card.actorUuid)?.name ?? message.speaker?.alias ?? "A creature",
    itemName: actorOf(card.itemUuid)?.name ?? "an action", kind: card.kind, rank: card.rank,
    attack: card.sections.includes("attack"), saves: card.sections.includes("saves") ? cardSaves(message) : [], count });
}

/**
 * Record an answer ("yes", "no", "done") for one target of a card.
 * @param {ChatMessage} message   the action card
 * @param {string} uuid           the target
 */
export async function answerPrompt(message, uuid, answer) {
  const card = message?.flags?.n5e?.card;
  if ( !card?.react ) throw new Error("This card has no reaction prompt.");
  const entry = answerEntry(card.react, uuid, answer, { userId: G().user.id });
  if ( message.isAuthor || G().user.isGM ) return message.update({ [`flags.n5e.card.react.answers.${promptKey(uuid)}`]: entry });
  const actor = actorOf(uuid);
  if ( !actor || !canModify(G().user, actor) ) throw new Error("You can't answer for that creature.");
  const { submitIntent } = await import("../automation/owner-intents.mjs");
  return submitIntent(actor, "reactPrompt", { cardMessageId: message.id, targetUuid: uuid, answer });
}

/** Active GM: a player's answer, checked against the card itself. */
export async function receivePromptAnswer(actor, { cardMessageId, targetUuid, answer }, user) {
  const message = G().messages.get(cardMessageId);
  const card = message?.flags?.n5e?.card;
  if ( !card?.react ) throw new Error("That card no longer asks for reactions.");
  if ( actor.uuid !== targetUuid || !canModify(user, actor) ) throw new Error("You can't answer for that creature.");
  const entry = answerEntry(card.react, targetUuid, answer, { userId: user.id });
  await message.update({ [`flags.n5e.card.react.answers.${promptKey(targetUuid)}`]: entry });
  return true;
}

/** The card's targets this user answers for that are still waiting. */
function myWaiting(message) {
  const card = message?.flags?.n5e?.card;
  if ( !card?.react || !reactionPromptsOn() ) return [];
  return (card.targets ?? []).filter(t => promptState(card.react, t.uuid) === "waiting" && answersFor(actorOf(t.uuid)));
}

const dialogs = new Map(), timers = new Map();

function closeDialog(id) {
  const open = dialogs.get(id);
  dialogs.delete(id);
  if ( open ) Promise.resolve(open.dialog.close()).catch(() => null);
}

async function send(message, uuid, answer) {
  try { await answerPrompt(message, uuid, answer); } catch (error) { globalThis.ui?.notifications?.warn(error.message); }
}

/** Open (or keep) this user's prompt for a card; close it when nothing is left to answer. */
export function syncPrompt(message, { force = false } = {}) {
  if ( !message?.flags?.n5e?.card?.react ) return;
  scheduleTimeout(message);
  const waiting = myWaiting(message);
  const key = waiting.map(t => t.uuid).sort().join("|");
  const open = dialogs.get(message.id);
  if ( !waiting.length ) return closeDialog(message.id);
  if ( open && open.key === key && !force ) return;
  closeDialog(message.id);
  const lines = cardPromptText(message, waiting.length).map(l => `<p>${esc(l)}</p>`).join("");
  const DialogV2 = foundry.applications.api.DialogV2;
  let dialog;
  if ( waiting.length === 1 ) {
    const t = waiting[0];
    dialog = new DialogV2({ window: { title: `Reaction: ${t.name}` }, content: lines,
      buttons: [{ action: "yes", label: "Yes", icon: "fa-solid fa-hand" }, { action: "no", label: "No", default: true }],
      submit: result => (result === "yes" || result === "no") && send(message, t.uuid, result) });
  } else {
    const rows = waiting.map((t, i) => `<div class="n5e-react-row"><span>${esc(t.name)}</span>
      <label><input type="radio" name="t${i}" value="yes"> Yes</label><label><input type="radio" name="t${i}" value="no" checked> No</label></div>`).join("");
    dialog = new DialogV2({ window: { title: "Reactions" }, content: `${lines}<div class="n5e-react-rows">${rows}</div>`,
      buttons: [{ action: "confirm", label: "Confirm", default: true,
        callback: (event, button) => waiting.map((t, i) => button.form.elements[`t${i}`]?.value === "yes" ? "yes" : "no") },
      { action: "none", label: "No to all", callback: () => waiting.map(() => "no") }],
      submit: async answers => { if ( Array.isArray(answers) ) for ( const [i, t] of waiting.entries() ) await send(message, t.uuid, answers[i]); } });
  }
  dialogs.set(message.id, { key, dialog });
  dialog.render({ force: true });
}

/** Re-draw the card when its next waiting target times out (counts as No). */
function scheduleTimeout(message) {
  clearTimeout(timers.get(message.id));
  timers.delete(message.id);
  const at = nextTimeout(message.flags.n5e.card.react);
  if ( at == null ) return;
  timers.set(message.id, setTimeout(() => {
    timers.delete(message.id);
    const latest = G().messages.get(message.id);
    if ( !latest ) return;
    globalThis.ui?.chat?.updateMessage?.(latest);
    syncPrompt(latest);
  }, Math.max(0, Math.min(2 ** 31 - 1, at - Date.now() + 50))));
}

/** Card row buttons: "Answer" (re-open the prompt) and "Done reacting". */
export function bindPromptButtons(box, message) {
  for ( const b of box.querySelectorAll("[data-n5e-react-ask]") ) b.addEventListener("click", ev => { ev.preventDefault(); syncPrompt(message, { force: true }); });
  for ( const b of box.querySelectorAll("[data-n5e-react-done]") ) b.addEventListener("click", ev => {
    ev.preventDefault();
    void send(message, b.dataset.n5eReactDone, "done");
  });
}

/** Pre-REACT1 worlds with "Reaction decision windows" on move to Reaction mode "hit and damage windows". */
async function migrateMode() {
  if ( !activeGM() ) return;
  try {
    if ( !G().settings.get("n5e", "reactionWindows") ) return;
    if ( rule("reactionMode") === "off" ) await G().settings.set("n5e", "reactionMode", "windows");
    await G().settings.set("n5e", "reactionWindows", false);
  } catch (error) { console.warn("n5e | reaction mode", error); }
}

export async function registerReactionPromptHooks() {
  const { registerIntentHandler } = await import("../automation/owner-intents.mjs");
  registerIntentHandler("reactPrompt", receivePromptAnswer);
  Hooks.on("createChatMessage", message => syncPrompt(message));
  Hooks.on("updateChatMessage", message => syncPrompt(message));
  Hooks.on("deleteChatMessage", message => { closeDialog(message.id); clearTimeout(timers.get(message.id)); });
  Hooks.once("ready", async () => {
    await migrateMode();
    for ( const m of G().messages?.contents.slice(-30) ?? [] ) syncPrompt(m);
  });
}
