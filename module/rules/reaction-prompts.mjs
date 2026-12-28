/**
 * REACT1 target reaction prompts (King 2026-12-22, docs/REACT1_SPEC.md). Pure rules: the GM's
 * Reaction mode, the prompt state each card target is in, the answers allowed next and the prompt text.
 *
 *   Reaction mode  "windows" — the existing hit and damage windows (AGENTS.md plan);
 *                  "prompts" — REACT1: every target of an attack or forced save is asked first;
 *                  "off"     — no reaction windows.
 *   Card flag      flags.n5e.card.react = { version, seconds, since: {uuid~: ms}, answers: {uuid~: {answer, userId, at}} }
 *                  (uuid keys stored with "~" for ".", as the card's results).
 *                  REACT1b: used: {uuid~: [{itemId, name, auto, at}]} — what the target used from its Yes list.
 *   States         waiting → yes ("reacting") → done; waiting → no; waiting past the timeout → "timeout",
 *                  which counts as No (Q: the existing reaction timeout).
 */
import { rule } from "./settings.mjs";

export const REACTION_MODES = Object.freeze(["windows", "prompts", "off"]);

/** The GM's Reaction mode. */
export function reactionMode(read = rule) {
  const mode = read("reactionMode");
  return REACTION_MODES.includes(mode) ? mode : "off";
}
export const reactionWindowsOn = (read = rule) => reactionMode(read) === "windows";
export const reactionPromptsOn = (read = rule) => reactionMode(read) === "prompts";

export const promptKey = uuid => String(uuid ?? "").replaceAll(".", "~");

/** Does a card with these sections ask its targets? (an attack or a forced save) */
export const cardAsks = sections => Array.isArray(sections) && (sections.includes("attack") || sections.includes("saves"));

/**
 * flags.n5e.card.react for a new card, or undefined when the card doesn't ask.
 * @param {object} o
 * @param {string[]} o.sections
 * @param {{uuid: string}[]} o.targets
 * @param {string|null} o.actorUuid   the attacker or caster (never asked about its own action)
 * @param {number} o.seconds          the reaction timeout (0 = none)
 */
export function reactFlag({ sections, targets = [], actorUuid = null, seconds = 0, now = Date.now() } = {}) {
  if ( !cardAsks(sections) ) return undefined;
  return { version: 1, seconds: Math.max(0, Number(seconds) || 0), since: sinceFor(targets, actorUuid, now), answers: {} };
}

/** since entries for targets added to a card (an area placed later). */
export function sinceFor(targets = [], actorUuid = null, now = Date.now()) {
  return Object.fromEntries(targets.filter(t => t?.uuid && t.uuid !== actorUuid).map(t => [promptKey(t.uuid), now]));
}

/**
 * A target's prompt state, or null when it isn't asked.
 * @returns {"waiting"|"reacting"|"no"|"done"|"timeout"|null}
 */
export function promptState(react, uuid, now = Date.now()) {
  if ( !react || typeof react !== "object" ) return null;
  const key = promptKey(uuid);
  const since = react.since?.[key];
  if ( since == null ) return null;
  const answer = react.answers?.[key]?.answer;
  if ( answer === "no" || answer === "done" ) return answer;
  if ( answer === "yes" ) return "reacting";
  if ( react.seconds > 0 && now >= Number(since) + react.seconds * 1000 ) return "timeout";
  return "waiting";
}

/** Is the target past its prompt (resolution may go on)? Targets not asked always are. */
export const promptResolved = state => state == null || state === "no" || state === "done" || state === "timeout";

/** Labels shown on the card row. */
export const PROMPT_LABELS = Object.freeze({ waiting: "Waiting for a reaction answer", reacting: "Reacting",
  no: "No reaction", done: "Reacted", timeout: "No answer (counts as No)" });

/**
 * Check an answer and return the entry to store. Throws when it isn't allowed now.
 * @param {"yes"|"no"|"done"} answer
 */
export function answerEntry(react, uuid, answer, { userId = null, now = Date.now() } = {}) {
  const state = promptState(react, uuid, now);
  if ( state == null ) throw new Error("This creature isn't asked on this card.");
  // REACT1b: from the Yes list, Done, or "Nothing fits" (counts as No).
  const allowed = state === "waiting" ? ["yes", "no"] : state === "reacting" ? ["done", "no"] : [];
  if ( !allowed.includes(answer) ) throw new Error(state === "timeout" ? "The time to answer has passed." : "This creature has already answered.");
  return { answer, userId, at: now };
}

/** The earliest time a waiting target times out (ms), or null. */
export function nextTimeout(react, now = Date.now()) {
  if ( !(react?.seconds > 0) ) return null;
  const times = Object.keys(react.since ?? {}).filter(k => promptState(react, k.replaceAll("~", "."), now) === "waiting")
    .map(k => Number(react.since[k]) + react.seconds * 1000);
  return times.length ? Math.min(...times) : null;
}

/**
 * The prompt's text (King: "X is attacking you, or cast a jutsu that forces a Y saving throw. Do you
 * have something to react with or that triggers with no reaction?").
 * @param {object} o
 * @param {string} o.actorName
 * @param {string} o.itemName
 * @param {"jutsu"|"attack"|"feature"} o.kind
 * @param {string|null} [o.rank]
 * @param {boolean} [o.attack]                         the card makes an attack
 * @param {{ability: string, dc: number|string}[]} [o.saves]   ability labels and DCs
 * @param {number} [o.count]                           creatures asked in this prompt
 */
export function promptText({ actorName = "", itemName = "", kind = "feature", rank = null, attack = false, saves = [], count = 1 } = {}) {
  const who = count > 1 ? "these creatures" : "you";
  const what = `${itemName}${kind === "jutsu" && rank ? ` (${rank}-Rank)` : ""}`;
  const lines = [];
  if ( attack ) lines.push(`${actorName} is attacking ${who} with ${what}.`);
  const named = saves.filter(s => s?.ability);
  if ( named.length ) {
    const list = named.map(s => `a ${s.ability} saving throw${s.dc != null && s.dc !== "" ? ` (DC ${s.dc})` : ""}`).join(" and ");
    lines.push(attack ? `It forces ${list}.` : `${actorName} ${kind === "jutsu" ? "cast" : "used"} ${what}, which forces ${list}.`);
  }
  if ( !lines.length ) lines.push(`${actorName} ${kind === "jutsu" ? "cast" : "used"} ${what} against ${who}.`);
  lines.push(count > 1 ? "Do any of them have something to react with, or that triggers with no reaction?"
    : "Do you have something to react with, or that triggers with no reaction?");
  return lines;
}

/** REACT1b: what a target used from its Yes list on this card: [{itemId, name, auto, at}]. */
export function usedOf(react, uuid) {
  const list = react?.used?.[promptKey(uuid)];
  return Array.isArray(list) ? list : [];
}

/** REACT1b: the stored list after recording one use (only while the target is reacting). */
export function addUse(react, uuid, { itemId, name, auto = false }, now = Date.now()) {
  if ( promptState(react, uuid, now) !== "reacting" ) throw new Error("This creature isn't reacting on this card.");
  if ( !itemId ) throw new Error("Nothing to record.");
  return [...usedOf(react, uuid), { itemId, name: String(name ?? ""), auto: !!auto, at: now }];
}
