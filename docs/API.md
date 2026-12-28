# N5e API for macros and modules

## Hooks (HOOK1)

Listen with `Hooks.on(name, fn)`. Hooks marked **pre** are called with `Hooks.call`: return `false` to stop
that step. Action-card hooks pass the card message, so `message.uuid` ties the steps of one action together.
The list lives in `module/hooks.mjs` (`N5E_HOOKS`).

| Hook | Arguments | When |
|---|---|---|
| `n5e.preRollMessage` | roll, spec, actor | A d20 roll (attack, save, check) is about to post. Change `roll.dice[i].options` (Dice So Nice appearance) or read `spec`. |
| `n5e.rolled` | message, data, actor | A d20 roll message was posted; `data` is `message.flags.n5e.roll`. |
| `n5e.bonusAdded` | message, original, bonus | A bonus was added after a roll (POST1); the new message replaces the original on its card. `bonus = {value, label, formula}`. |
| `n5e.jutsuCast` | actor, item, message | A jutsu's cast card was posted. |
| `n5e.actionCardCreated` | message, card | An action card was posted (on the poster's client); `card = message.flags.n5e.card`. |
| `n5e.actionCardResult` | message, entries | Results (attack, damage, saves, applied, effects) were written into an action card. |
| `n5e.preApplyDamage` | actor, context | **pre**: damage or healing is about to be applied to one creature; `context = {plan, data, mode}`. Return `false` to skip that creature. |
| `n5e.damageApplied` | actor, context | Damage or healing was applied; `context = {total, mode, data, dropsToZero}`. |
| `n5e.conditionInflicted` | actor, effect, context | A condition or state was applied from an action card's failed save; `context = {key, ranks, kind, save}`. |
| `n5e.reactionDecision` | message, decision | A reaction window was answered. |
| `n5e.summoned` | caster, item, tokens | Allied summons were placed. |
| `n5e.registryChanged` | registry, key, value | A content registry changed (amps, clan conditions). |

Example: a macro module that whispers the GM when a creature drops to 0 HP.

```js
Hooks.on("n5e.damageApplied", (actor, { dropsToZero }) => {
  if ( dropsToZero ) ChatMessage.create({ content: `${actor.name} is down.`, whisper: ChatMessage.getWhisperRecipients("GM") });
});
```

Example: cancel damage to a creature marked as a training dummy.

```js
Hooks.on("n5e.preApplyDamage", actor => !actor.getFlag("world", "dummy"));
```

## Text links

`@Check[prc dc=12]`, `@Save[dex dc=15]`, `@Damage[2d6 fire]`, `@Heal[2d8 + 3]` (LINK1) are the twins of
`[[/check …]]`, `[[/save …]]`, `[[/damage …]]` and `[[/heal …]]`, with the same arguments and an optional
`{label}`. `@Condition[bruised]`, `@State[prone]` and `@N5eBrowse[jutsu]{Jutsu}` (opens the Compendium Browser
on a tab) work in any journal, description or chat card.

## game.n5e.api

`game.n5e.api` (module/api.mjs) holds the helpers macros use: `runSmokeTests()`, `rollDice`, `applyAmp`,
`endAmp`, `summonAllied`, `submitIntent`, `registerCondition`, `registerKeyword` and others; see that file.

## Quench (TEST2)

With the Quench module active, its flask button lists **N5e: smoke checks**: system and content loaded,
defaults, the smoke check on an unsaved actor, and the main windows opening and closing. Nothing in the
world changes.
