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
import { reactionPromptsOn, promptState, answerEntry, promptKey, promptText, nextTimeout, addUse } from "../rules/reaction-prompts.mjs";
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

/**
 * REACT1b: record a feature or jutsu a target used from its Yes list (the card's author or a GM writes it;
 * anyone else asks the active GM, checked against the card).
 */
export async function recordReactionUse(message, uuid, use) {
  const card = message?.flags?.n5e?.card;
  if ( !card?.react ) throw new Error("This card has no reaction prompt.");
  const list = addUse(card.react, uuid, use);
  if ( message.isAuthor || G().user.isGM ) return message.update({ [`flags.n5e.card.react.used.${promptKey(uuid)}`]: list });
  const actor = actorOf(uuid);
  if ( !actor || !canModify(G().user, actor) ) throw new Error("You can't react for that creature.");
  const { submitIntent } = await import("../automation/owner-intents.mjs");
  return submitIntent(actor, "reactUse", { cardMessageId: message.id, targetUuid: uuid, itemId: use.itemId, name: use.name, auto: !!use.auto });
}

/** Active GM: a player's Yes-list use, checked against the card. */
export async function receiveReactionUse(actor, { cardMessageId, targetUuid, itemId, name, auto }, user) {
  const message = G().messages.get(cardMessageId);
  const card = message?.flags?.n5e?.card;
  if ( !card?.react ) throw new Error("That card no longer asks for reactions.");
  if ( actor.uuid !== targetUuid || !canModify(user, actor) || !actor.items?.get(itemId) ) throw new Error("You can't react for that creature.");
  await message.update({ [`flags.n5e.card.react.used.${promptKey(targetUuid)}`]: addUse(card.react, targetUuid, { itemId, name, auto }) });
  return true;
}

/**
 * REACT1b: the next chat message from this creature (its reaction's own card) is stamped
 * flags.n5e.reactionFor = {cardId, targetUuid}, so the action card can link it. Two minutes at most.
 */
let pendingSource = null;
export function setReactionSource(cardId, targetUuid, actorId) {
  pendingSource = { cardId, targetUuid, actorId, at: Date.now() };
}

/** REACT1c: after answering, the target's save opens for the user who answered (when it hasn't saved). */
async function openPendingSave(message, uuid) {
  const card = G().messages.get(message.id)?.flags?.n5e?.card ?? message.flags?.n5e?.card;
  if ( !card?.sections?.includes("saves") ) return;
  const { savesOf } = await import("../rules/action-card.mjs");
  if ( Object.keys(savesOf(card.results ?? {}, uuid)).length ) return;
  const { onActionCardClick } = await import("./action-card.mjs");
  await onActionCardClick(G().messages.get(message.id) ?? message, { dataset: { n5eCardSave: "0", target: uuid }, disabled: false }, null);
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

export async function send(message, uuid, answer) {
  try { await answerPrompt(message, uuid, answer); } catch (error) { globalThis.ui?.notifications?.warn(error.message); return; }
  // REACT1b: Yes opens the list of the creature's features and jutsu; REACT1c: No or Done opens its save.
  try {
    if ( answer === "yes" ) await openReactionList(message, uuid);
    else await openPendingSave(message, uuid);
  } catch (error) { console.warn("n5e | reaction prompt", error); }
}

/** REACT1b: the Yes list for one target (applications/reaction-list.mjs). */
export async function openReactionList(message, uuid) {
  const actor = actorOf(uuid);
  if ( !actor ) return null;
  const { default: ReactionList } = await import("../applications/reaction-list.mjs");
  return ReactionList.open(message, actor);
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
  for ( const b of box.querySelectorAll("[data-n5e-react-list]") ) b.addEventListener("click", ev => { ev.preventDefault(); void openReactionList(message, b.dataset.n5eReactList); });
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
  registerIntentHandler("reactUse", receiveReactionUse);
  // REACT1b: stamp the reaction's own card so the action card links it.
  Hooks.on("preCreateChatMessage", (doc, data, options, userId) => {
    if ( !pendingSource || userId !== G().user.id ) return;
    if ( Date.now() - pendingSource.at > 120000 ) { pendingSource = null; return; }
    if ( (data.speaker?.actor ?? doc.speaker?.actor) !== pendingSource.actorId ) return;
    doc.updateSource({ "flags.n5e.reactionFor": { cardId: pendingSource.cardId, targetUuid: pendingSource.targetUuid } });
    pendingSource = null;
  });
  Hooks.on("createChatMessage", message => syncPrompt(message));
  Hooks.on("updateChatMessage", message => syncPrompt(message));
  Hooks.on("deleteChatMessage", message => { closeDialog(message.id); clearTimeout(timers.get(message.id)); });
  Hooks.once("ready", async () => {
    await migrateMode();
    for ( const m of G().messages?.contents.slice(-30) ?? [] ) syncPrompt(m);
  });
}
