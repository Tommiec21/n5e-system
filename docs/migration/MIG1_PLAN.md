# MIG1: converting N5eB worlds to N5e 4.0

Plan of record: "Plan: converting N5eB worlds to N5e 4.0" (Claude Docs, https://claude.ai/artifact/7Zrmjn4P4M7H9i6PXfAXHW).
Source system: N5eB 3.1.1 (system id `n5eb`, Benni; a dnd5e 5.x fork). Upload kept on King's PC at
`ContextFile\n5eb`; index extracted to `ContextFile\n5eb-migration\n5eb-index.json` (not committed: N5eB content).

## Decisions (King, 2026-12-28; revised, replacing the first answers)
1. A clean conversion: only class, subclass and clan features carry over, as 4.0 versions for the character's level.
2. Everything else (jutsu, feats, items, backgrounds, classmods, third-party/homebrew) is listed in a Conversion
   Notes journal everyone can see: a page per player, "Player 1 - What didn't translate", grouped by category;
   each category opens the 4.0 Compendium Browser on that category so the player picks replacements.
3. HP and chakra are recalculated by 4.0. Characters keep their current money.
4. NPCs and summons are brought over with their numbers; their attacks and features come over as text features
   (original description and numbers) and are listed on the GM page (King, 2026-12-28).

## Approach
Export macro in the N5eB world → one bundle file → Import window in a new N5e world (preview, import, Conversion
Notes). Batches: MIG1a match table · MIG1b export/import shell · MIG1c characters and NPCs · MIG1d Conversion Notes.

## MIG1a: match table (0.118.0-alpha.1)
- `module/migration/n5eb/names.mjs`: name rules shared with the future importer (normalize, variants, keys,
  type targets, similarity).
- `tools/migration/n5eb-match.mjs <index>`: writes `module/migration/n5eb/map.json` (N5eB uuid → N5e uuid; exact and
  alias approved, suggestions pending) and `docs/migration/N5EB_MATCH_REPORT.md` (per-pack counts, numbered
  suggestions S#, ambiguous A#, unmatched by pack).
- Rules: exact normalized name; alias (accents, "X Release:" prefix, "Jutsu" suffix, parentheticals, plurals,
  spacing, "A/B" names, renames such as Synthetic Human → Jinzo); close names on the part after the release
  prefix (similarity ≥ 0.85 and ≤ 3 edits) as suggestions; a feature whose N5e namesake belongs to another named
  class or clan is not a match. Several candidates are told apart by folder words, rank and discipline.
- First run: 12,262 N5eB documents → 1,651 matched (1,523 exact, 128 alias), 44 suggested, 11 ambiguous,
  10,556 without an N5e 4.0 version.
- The S#/A# review is no longer needed: only class, subclass and clan matches are used (all exact or alias).
- The map lives at `module/migration/n5eb/map.json` (shipped with the system).

## MIG1b: export macro and import window (0.119.0-alpha.1)
See docs/migration/MIG1B_SPEC.md.

## MIG1c: characters and NPCs (0.120.0-alpha.1)
See docs/migration/MIG1C_SPEC.md. King 2026-12-28: the Conversion Notes also show each character's N5eB level-up picks as readable text ("Original picks"), recorded by MIG1c.

## MIG1d: Conversion Notes (0.121.0-alpha.1)
See docs/migration/MIG1D_SPEC.md. MIG1 complete (pending King's in-game testing).
