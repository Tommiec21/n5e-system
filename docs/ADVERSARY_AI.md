# Adversary AI

A rules-based combat AI for adversaries (King, 2026-12-31): decision tree plus scoring, like a video game AI. No language model.
Plan: https://claude.ai/artifact/U6mWhh86vytv2fLYAJgguo

## Flow
snapshot (workflow/adversary-ai.mjs) -> goal (rules/adversary-ai/trees.mjs) -> score each option (score.mjs) -> ranked suggestions (decide.mjs)

## Files
| File | Holds |
| --- | --- |
| rules/adversary-ai/profile.mjs | The GM's profile choices and defaults (provisional) |
| rules/adversary-ai/tree.mjs, trees.mjs | Decision tree nodes and the default goal tree |
| rules/adversary-ai/options.mjs | Item activities -> usable option |
| rules/adversary-ai/score.mjs | Score of one option on one target |
| rules/adversary-ai/decide.mjs | Puts it together; pure and deterministic |
| workflow/adversary-ai.mjs | Foundry reading, GM whisper card, profile window |

## In 0.135.0
- Open an adversary sheet, header menu: "AI: combat profile" (with an Abilities button), "AI: suggest turn".
- Temperaments, difficulty, targeting, retreat, chakra, knowledge and downed foes change the suggestions.
- Movement: a Move token button on the card, or by itself on its turn. Square grids; walls respected.
- Catalog: assets/ai/catalog.json (rebuild with node tools/content/build-ai-catalog.mjs).
- GM submissions arrive as "request" reports titled "Adversary AI abilities (n)".

## Agree (0.137.0)
The whisper has drop-downs (action, bonus action, targets, movement) and an Agree button: move, target, roll a chosen weapon or unarmed attack. The GM applies damage. Jutsu and features are targeted only.

## Teaching the AI a submitted ability
Add an entry to assets/ai/tactics.json keyed by the item identifier (or slugified name):
`{"kind": "damage|control|heal|buff", "activation": "action|bonus", "range": 30, "average": 14, "area": null, "conditions": []}`

## Not yet done
- Rolling, template placement, reactions, stances, team plans.
- Difficult terrain, elevation, cover, hex and gridless movement.

## Weighted dice
module/rules/weighted-d20.mjs and module/dice/weighted.mjs. Any new d20 roll for an actor must pass through weigh(roll, actor).
