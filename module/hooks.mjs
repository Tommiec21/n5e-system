/**
 * HOOK1 (SMALL1, King 2026-12-28): the N5e hooks macro and module authors can listen to. Each is called with
 * Hooks.callAll (listeners can't stop it) unless it says "pre", which is called with Hooks.call: a listener
 * that returns false stops that step. Every action-card hook carries the card message, so its uuid
 * (message.uuid) ties the steps of one action together. docs/API.md lists them with examples.
 */

/** name → {args, when}. Kept in step with docs/API.md (tests/small1.test.mjs checks). */
export const N5E_HOOKS = Object.freeze({
  "n5e.preRollMessage": { args: "roll, spec, actor", when: "a d20 roll (attack, save, check) is about to post; change roll.dice options (Dice So Nice appearance) or spec" },
  "n5e.rolled": { args: "message, data, actor", when: "a d20 roll message was posted; data = message.flags.n5e.roll" },
  "n5e.bonusAdded": { args: "message, original, bonus", when: "a bonus was added after a roll (the new message replaces the original on its card); bonus = {value, label}" },
  "n5e.jutsuCast": { args: "actor, item, message", when: "a jutsu's cast card was posted" },
  "n5e.actionCardCreated": { args: "message, card", when: "an action card was posted; card = message.flags.n5e.card" },
  "n5e.actionCardResult": { args: "message, entries", when: "results (attack, damage, saves, applied, effects) were written into an action card" },
  "n5e.preApplyDamage": { args: "actor, context", when: "pre: damage is about to be applied to one creature; context = {plan, data, mode}; return false to skip that creature" },
  "n5e.damageApplied": { args: "actor, context", when: "damage or healing was applied to one creature; context = {total, mode, data, dropsToZero}" },
  "n5e.conditionInflicted": { args: "actor, effect, context", when: "a condition or state was applied from an action card's failed save; context = {key, ranks, kind, save}" },
  "n5e.reactionDecision": { args: "message, decision", when: "a reaction window was answered (existing)" },
  "n5e.summoned": { args: "caster, item, tokens", when: "allied summons were placed (existing)" },
  "n5e.registryChanged": { args: "registry, key, value", when: "a content registry changed (amps, clan conditions; existing)" }
});

/** Call an N5e hook (no-op outside Foundry). */
export function callHook(name, ...args) {
  try { globalThis.Hooks?.callAll?.(name, ...args); }
  catch (error) { console.error(`n5e | hook ${name}`, error); }
}

/** Call a "pre" hook: false when a listener returned false (stop the step). */
export function callPreHook(name, ...args) {
  try { return globalThis.Hooks?.call?.(name, ...args) !== false; }
  catch (error) { console.error(`n5e | hook ${name}`, error); return true; }
}
