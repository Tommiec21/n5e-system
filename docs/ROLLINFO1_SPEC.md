# ROLLINFO1: roll inspector and decisive modifiers (approved)

King 2026-12-28: QRY1 dropped, "start ROLLINFO1". From the PF2e parity review: "Roll inspector (every modifier,
option and predicate behind a roll): breakdown on the card; no inspector."

## R1 Roll inspector
- A magnifier button on every N5e roll card and on each target row of an action card.
- Opens a window for that roll:
  - The dice: each d20 rolled, which one was kept (advantage or disadvantage) and why, rerolls (Will of Fire),
    the natural result and the crit range.
  - Every modifier: its label, its value, where it came from (the item, effect, condition or Amp), and whether it
    was unticked, added by the roller, or changed by another effect (old value and what changed it).
  - The total, then the DC or AC and the result: how far over or under, and the four-tier thresholds
    (Critical Failure / Failure / Success / Critical Success) for four-tier saves.
  - Anything added after the roll (Bonus after the roll) and the new total.
  - Damage rolls: each damage part and type, the dice, crit doubling, then what applying did to each target
    (resistance, vulnerability, DR, Bruised, interception), using the existing damage trace.
- Who can open it: whoever can see the roll's breakdown under the current settings (the GM always).

## R2 Decisive modifiers
- When a single modifier changed the outcome (without it, a hit would be a miss, a pass a fail, or the degree
  would be different), the card marks it: "Decided by Bless (+1d4)".
- In the breakdown and the inspector, that modifier is highlighted with a ⚑ mark (not colour alone).
- Works for attacks against AC, checks and saves against a DC, and four-tier degrees.
- Only shown to those who can see the DC or AC (existing visibility settings).

## R3 Settings
These already exist and stay as they are:
- Players see NPC roll breakdowns · Hide damage NPCs take · Secret checks · Attack results shown to players ·
  DCs and pass/fail shown to players · Roll edits shown to.
- They move together under a new **Roll information** group in N5e Rules.
- New: **Decisive modifier mark** (on by default).

## King's answers (2026-12-28)
- Approved as written. Q-RI1: other players keep seeing player roll breakdowns, as today.

## Progress log
- 2026-12-28 Claude: ROLLINFO1a (R2 decisive mark, R3 Roll information group) built, 0.128.0-alpha.1. rollinfo1a tests passed on attempt 1. ROLLINFO1b (the inspector) next.
- 2026-12-28 Claude: ROLLINFO1b (R1 roll inspector) built, 0.129.0-alpha.1. rollinfo1b tests: attempt 1 failed (test numbers: a total of 18 vs DC 15 has no decisive 3-point modifier), attempt 2 passed. ROLLINFO1 complete.
