# MIG1b: export macro and import window

Approved by King 2026-12-28 ("Build it"). Plan: docs/migration/MIG1_PLAN.md.

## Export (in the N5eB world)
- `EXPORT_MACRO` (module/migration/n5eb/bundle.mjs), copied from the Import window and run as a Script macro
  by the GM. Saves `<world id>-n5eb-export.json`: format `n5eb-export` v1, system, versions, world, export date,
  users (id, name, role, character, colour, avatar), folders, actors, world items, journals, scenes, roll tables,
  playlists, macros, cards (each `toObject()`). Shows the counts. Changes nothing. World compendiums are not
  included (drag their contents into the world first).

## Import (in a new N5e world, GM only)
- Game Settings → Import an N5eB world (applications/migration/n5eb-import.mjs, templates/apps/n5eb-import.hbs).
- Choose the file → `validateBundle` (format, version, source system, list shapes).
- Preview (`previewBundle`): new vs already-here counts per collection; actors and world items listed as coming
  next; characters with player, level, class, subclass, clan and whether each has a 4.0 version (names against
  the n5e.classes / n5e.clans indexes with `matchKeys`; "Uzumaki Clan" = Uzumaki); missing players.
- Import (`importFoundryDocuments`): ids kept (`keepId`), existing ids skipped (re-import creates nothing new),
  missing non-GM players created without passwords (optional checkbox), owners remapped by user name,
  folders created one depth level at a time, chunks of 100 retried one by one when refused (failures listed).
- Prepared per document (`prepareDocument`): `flags.n5e.n5ebImport {id, collection}`; compendium folders skipped;
  N5eB journal page subtypes (class, rule, spells, subclass, map) become text pages keeping their text
  (`flags.n5e.n5ebPageType`); script macros that mention dnd5e / Midi-QOL / DAE / Active Auras / Babonus get a
  note line and `n5ebImport.dnd5e`; roll-table results linking N5eB compendium entries become text results;
  scene token deltas keep only name and image (MIG1c rebuilds the actors with the same ids).

## Not in MIG1b
- Characters, NPCs, world items: MIG1c. Conversion Notes: MIG1d.

## Tests
- tests/mig1b.test.mjs: the macro run in a VM against a fake N5eB world; validation; user mapping and ownership;
  preview from the real N5eB Naruto Uzumaki character and a rules journal (tests/data/n5eb, text stripped);
  document preparation; folder order, id keeping, skipping, player creation, failure isolation, re-import.

## Progress log
- 2026-12-28 Claude: built MIG1b (0.119.0-alpha.1). In-game testing by King.
- 2026-12-28 CI failed: the fixture sat in gitignored tests/fixtures/ (attempt 3 of 3). King approved a 4th attempt; fixture moved to tests/data/n5eb; CI passed; released 0.119.0-alpha.1.
