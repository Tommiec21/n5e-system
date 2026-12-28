# MIG1c: characters and NPCs

Approved by King 2026-12-28 ("Build it"). Plan: docs/migration/MIG1_PLAN.md. Code: module/migration/n5eb/actors.mjs
(pure planning), module/migration/n5eb/convert.mjs (Foundry side), run by the Import window after MIG1b's documents.

## Characters (a clean conversion)
- Same id (scene tokens link back up), name, portrait, token look (texture, size, name, disposition, link; no dnd5e
  bars or flags), folder, owner (remapped by user name), biography, age, ability scores (N5eB values, which already
  include their increases; `flags.n5e.abilityBase` manual so no starting-scores prompt), Ryo.
- Class, subclass and clan: the MIG1a map by compendium source, then names (`matchKeys`; "Uzumaki Clan" = Uzumaki).
- Build: the 4.0 clan item first (`clanAppliedLevels` empty, no `clanSetup`, so dropping the clan on the sheet again
  runs its setup window for skills, affinity, branch and choices), then the 4.0 class (`freshClassData`) levelled
  1 → N5eB level with `stepsForLevel` + `applyLevel`; the matched subclass is placed at the class's subclass level
  (its `subclassSteps` added). Not applied: ability increases (scores kept), jutsu slots, jutsu swaps, the pools
  step. Every other pick (options, item choices, feats, traits, Mastery) is applied empty, made later in Level
  History; listed in `flags.n5e.n5ebImport.pendingChoices`.
- HP and chakra from the 4.0 build, current values set to the new maximums.
- No 4.0 class or clan: the actor keeps scores and Ryo; `n5ebImport.missing` lists it; its old class or clan features
  are leftovers ("Class and clan features").
- Recorded for the Conversion Notes (MIG1d), `flags.n5e.n5ebImport`: N5eB class/subclass/clan names and level,
  `leftovers` by category (Jutsu, Feats, Items, Backgrounds, Class Mods, Class and clan features, Third party:
  t7- and hb- compendium sources), `history` (the N5eB level-up record as readable lines by level: HP and chakra
  rolls, granted and chosen items, ability increases or feats, trait picks, subclass).
- Players get their characters back (`user.character`).

## NPCs and summons
- Player-style build (`details.build: "character"`), level = CR, Rank from N5eB's rank, ability scores, saves,
  skills (ccl → Chakra Control, nsh → Ninshou; Crafting dropped), HP (`hpMax`), chakra (`cpMax` when set), AC (flat,
  or the N5eB formula with @details.cr and ability modifiers), speeds, affiliation, creature type.
- Every item becomes a text feature (`feat`, category `npcStrikes` for attacks, `npcAbilities` otherwise): the
  original description with a bold line of its numbers ("Melee attack +13 · 3d6 + 9 bludgeoning", saves and DCs,
  healing). Listed on the GM page in MIG1d.

## Not in MIG1c
- World items and the Conversion Notes journal: MIG1d.

## Tests
- tests/mig1c.test.mjs: Naruto Uzumaki (real N5eB data) → Ninjutsu Specialist 3, Uzumaki; leftovers and categories;
  history lines; a real N5eB NPC (Ultimate Divine Providence) with its attack line and AC formula; the conversion
  order (clan, class, levels 1-3, skipped steps, subclass placement, open picks, full HP/CP, character assignment,
  re-import skipping); the preview's 4.0 column.

## Progress log
- 2026-12-28 Claude: built MIG1c (0.120.0-alpha.1). In-game testing by King.
