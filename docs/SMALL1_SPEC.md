# SMALL1: the small batches together

King 2026-12-28: "All Small Batches, merge together into a single batch, and work on them." From the gap plan
(Plan: closing N5e's gaps): HOOK1, POST1, LINK1, AURA2, TEST2, FX1. Released as 0.122.0-alpha.1.

- HOOK1: module/hooks.mjs (N5E_HOOKS, callHook, callPreHook); calls in dice/roll.mjs, workflow/cast.mjs,
  workflow/apply-damage.mjs, workflow/action-card.mjs, workflow/post-bonus.mjs; docs/API.md.
- POST1: rules/post-bonus.mjs (parseBonus, bonusAfterRoll, outcomeLine), workflow/post-bonus.mjs (dialog, new
  roll message with rerollOf, so the card replaces the original); buttons on roll cards (dice/roll.mjs cardHTML)
  and card tiles (workflow/card-layout.mjs). d20 rolls only (attack, save, check); damage rolls are not changed.
- LINK1: rules/enrichers.mjs AT_ROLL_PATTERN / atRollParts; applications/enrichers.mjs "n5eAtRoll".
- AURA2: rules/aura-rings.mjs (auraRings), canvas/aura-rings.mjs (PIXI ring as a token child), client setting
  showAuraRings.
- TEST2: testing/quench.mjs (batch "n5e.smoke", registered on quenchReady). Run by King in his own world.
- FX1: integrations/fx-rules.mjs (DISCIPLINE_DICE, diceColorset, FX_MODES, fxPlan), integrations/fx.mjs
  (diceSoNiceReady colour sets; n5e.preRollMessage sets the colour set; n5e.jutsuCast plays the item's
  flags.n5e.fx with Sequencer); item sheet Description tab field; client settings diceSoNiceDisciplines,
  sequencerJutsu.
- Tests: tests/small1.test.mjs. Attempts: focused run 1 failed (the test called .catch on a sync check), 2 passed;
  CI is attempt 3. tests/item-sheet.test.mjs: 1 failed (the test harness has no selectOptions helper; options now built in the context), 2 passed; CI is attempt 3.
