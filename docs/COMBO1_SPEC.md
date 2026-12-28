# COMBO1: REACT1b, REACT1c, TRIG2, RULE2, EFFP1, A11Y1 (and the NPC HUD)

King 2026-12-28: "All of these should go as the next batch." Spec approved with answers:
- Hotbar slot keys: **1–0** trigger the HUD hotbar while it is showing (Foundry's macro bar otherwise).
- NPC HUD (Q-G3): **yes**, the token action HUD works for NPCs too (the GM, or an NPC's owner).

Released in four parts, each published before the next: COMBO1a REACT1b+c · COMBO1b TRIG2+RULE2 ·
COMBO1c EFFP1 + NPC HUD · COMBO1d A11Y1.

## REACT1b: the Yes list (docs/REACT1_SPEC.md R2)
- After Yes, a window lists every feature and jutsu as pills like the sheet's, by section, then rank, then name
  (King Q-R2). Each shows activation and cost; whether the creature's reaction is still free is shown at the top.
- Single click: its full text. Double click: use it (a jutsu opens its cast window; a feature posts its use).
  The use is linked to the card (the next message from that creature is stamped flags.n5e.reactionFor) and
  recorded in the card (flags.n5e.card.react.used). Its action economy (reaction, bonus action, action) is
  marked used; "No action" spends nothing.
- Automated reactions (items with an enabled flags.n5e.reaction recipe: Deflection, Uncanny Dodge) keep their
  automation: in prompt mode, applying the card's damage to that creature applies the recipe (reduction roll,
  multiplier, cost).
- Done returns to the attack or save. Nothing fits counts as No.

## REACT1c: resolve and record (R3, R4)
- The attack is compared with the target's AC as it stands after reactions (live AC on the card in prompt mode).
- Answering No, Nothing fits or Done opens that target's save for the user who answered (their roll dialog
  with its extra-modifier rows; the GM for NPCs), when the card forces a save the target hasn't made.
- The card row records the answer, the reactions used (by name), then the attack or save, damage and effects.

## TRIG2: more trigger events (rule elements `on:`)
beforeRoll, beforeDamageTaken, conditionApplied, conditionEnded (`onCondition` limits it to one key),
effectCreated, effectEnded, roundEnd, combatEnd (every combatant). Existing outcomes and oncePerTurn.

## RULE2: elements that change other sources
- adjustModifier: selector + `source` (the modifier's label, e.g. "Bless", "Weakened") + mode add | upgrade (at
  least) | downgrade (at most) | override | suppress, + value. The breakdown shows the old value struck through.
- itemAlteration: items picked by `itemType`, `keyword` or `itemName`; `property` cost | range | areaSize |
  damageDice | uses | activation; mode add | override; while the source is active. Item data is never written.
- Both in the effect editor's element list.

## EFFP1: effects panel
- For the controlled token: Amps (Rule of 3 count), conditions with ranks, states, concentration; time left in
  rounds, source, text on hover; × removes, + / − change ranks. Top-left by the scene controls, draggable, position
  remembered. Opened from the token HUD, the action HUD band and a keybinding.

## NPC HUD
- The token action HUD for NPC tokens (GM or owner): the NPC's strikes, jutsu, features and stat line.

## A11Y1
- Keybindings: toggle HUD, Quick Reference, effects panel, End turn, next / previous HUD tab, hotbar slots 1–0
  (only while the HUD hotbar shows; Foundry's macro bar otherwise). Tab / Enter / Space on HUD pills and panel
  entries, Escape closes. A label on every icon-only control; text or an icon beside colour-only cues.

## Progress log
- 2026-12-28 King approved COMBO1 (1–0 keys, NPC HUD yes). Claude building COMBO1a.
- 2026-12-28 Claude: COMBO1a (REACT1b+c) built, 0.123.0-alpha.1. Tests: combo1a + react1 focused run 1 passed; CI is attempt 2.
- 2026-12-28 COMBO1b (TRIG2 + RULE2) built, NOT released: tests/combo1b.test.mjs failed twice and work stopped (AGENTS.md
  limit). Attempt 1: the test expected "-2" where the breakdown prints a minus sign "−2", and read `.length` of a list
  that is never made on an unaltered item. Attempt 2: `alterationsFor(actor)` returned 0 because the test's element
  has no `key: "itemAlteration"` (test data). Waiting for King's direction. Branch wip/combo1b.
- 2026-12-28 King approved a third attempt. Test data fixed (the element's key); other tests run locally; CI is attempt 3. Released as 0.124.0-alpha.1 if it passes. Note: adjustModifier and itemAlteration are written in the effect editor's Advanced (JSON) row, not the point-and-click builder.
- 2026-12-28 COMBO1c built: effects panel (rules/effects-panel.mjs, applications/effects-panel.mjs) and NPC HUD (hudEligible). combo1c tests passed on attempt 1.
- 2026-12-28 COMBO1d (A11Y1) built: rules/a11y.mjs, applications/keybindings.mjs, HUD keyboard use, 13 labels. combo1d tests passed on attempt 1. COMBO1 complete.
