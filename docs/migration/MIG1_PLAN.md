# MIG1: converting N5eB worlds to N5e 4.0

Plan of record: "Plan: converting N5eB worlds to N5e 4.0" (Claude Docs, https://claude.ai/artifact/7Zrmjn4P4M7H9i6PXfAXHW).
Source system: N5eB 3.1.1 (system id `n5eb`, Benni; a dnd5e 5.x fork). Upload kept on King's PC at
`ContextFile\n5eb`; index extracted to `ContextFile\n5eb-migration\n5eb-index.json` (not committed: N5eB content).

## Decisions (King, 2026-12-28)
1. Content that matches N5e is swapped for the N5e 4.0 version.
2. Classes and clans convert to 4.0; each character's class and clan features are rebuilt from 4.0 for their level.
3. Content N5e doesn't have (third-party t7-, homebrew hb-, classmods, Cooking-Nin, Intelligence Operative,
   Puppet Master, Science-Nin) is imported as converted Legacy items, marked for review.
4. Claude drafts a 3.x → 4.0 condition table for approval during MIG1d.

## Approach
Export macro in the N5eB world → one bundle file → Import window in a new N5e world (preview, import, Conversion
report journal). Batches: MIG1a match table · MIG1b export/import shell · MIG1c items · MIG1d characters ·
MIG1e NPCs and links · MIG1f report.

## MIG1a: match table (0.118.0-alpha.1)
- `module/migration/n5eb/names.mjs`: name rules shared with the future importer (normalize, variants, keys,
  type targets, similarity).
- `tools/migration/n5eb-match.mjs <index>`: writes `data/migration/n5eb-map.json` (N5eB uuid → N5e uuid; exact and
  alias approved, suggestions pending) and `docs/migration/N5EB_MATCH_REPORT.md` (per-pack counts, numbered
  suggestions S#, ambiguous A#, unmatched by pack).
- Rules: exact normalized name; alias (accents, "X Release:" prefix, "Jutsu" suffix, parentheticals, plurals,
  spacing, "A/B" names, renames such as Synthetic Human → Jinzo); close names on the part after the release
  prefix (similarity ≥ 0.85 and ≤ 3 edits) as suggestions; a feature whose N5e namesake belongs to another named
  class or clan is not a match. Several candidates are told apart by folder words, rank and discipline.
- First run: 12,262 N5eB documents → 1,651 matched (1,523 exact, 128 alias), 44 suggested, 11 ambiguous,
  10,556 without an N5e 4.0 version.
- Pending: King's answers on S# and A#; then re-run with the accepted choices recorded.
