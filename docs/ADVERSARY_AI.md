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

## Stage 1 (now): suggestions only
Open an adversary sheet, header menu: "AI: combat profile", "AI: suggest turn".

## Not yet done
- Walls, terrain, cover, elevation (distance is straight-line).
- Cones and lines (areas are counted as a circle; friendly fire is approximate).
- Movement, template placement, rolling, reactions, stances, team play.
- Difficulty is stored but has no effect until something acts on its own.
