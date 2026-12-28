## 0.122.0-alpha.1 — Small batches together (SMALL1: HOOK1, POST1, LINK1, AURA2, TEST2, FX1)

- **Bonus after the roll** (POST1): a **+ Bonus after the roll** button on d20 roll cards, and a small **+** on an action card's attack and save results. Type a number or dice (2, -1, 1d4) and what it is (Bless, a forgotten feature); a new roll posts with the new total and outcome, replaces the old one on its card, and keeps the bonus in the roll breakdown. The roller's owner or the GM.
- **Aura rings** (AURA2): a ring around a token for each active aura or zone: green affects allies, red enemies, blue everyone. Client setting **Show aura rings**.
- **Text links** (LINK1): `@Check[prc dc=12]`, `@Save[dex dc=15]`, `@Damage[2d6 fire]` and `@Heal[2d8 + 3]` in journals, descriptions and cards, the same as the `[[/…]]` links.
- **Dice So Nice and Sequencer** (FX1, both optional): with Dice So Nice, discipline dice are coloured (Ninjutsu blue, Genjutsu purple, Taijutsu red, Bukijutsu gold). With Sequencer, a jutsu can name an animation on its item sheet (Description tab: file and how it plays: from the caster to each target, on each target, or on the caster), played when it is cast. Client settings for both.
- **Hooks for macros and modules** (HOOK1): named hooks at each step (roll posted, bonus added, jutsu cast, action card created, results recorded, before and after damage, condition inflicted), listed with examples in `docs/API.md`.
- **Quench test batch** (TEST2): with the Quench module, run **N5e: smoke checks** from its flask button after an update (nothing in the world changes).

