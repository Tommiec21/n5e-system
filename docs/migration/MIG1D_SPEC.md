# MIG1d: Conversion Notes

King 2026-12-28 ("Build the next batch"; design from the MIG1 plan). Code: module/migration/n5eb/notes.mjs (pure
pages), `writeConversionNotes` in module/applications/migration/n5eb-import.mjs, the `@N5eBrowse[tab]{label}`
enricher in module/applications/enrichers.mjs.

## The journal
- "Conversion Notes", written at the end of every import (rewritten in place on a later import; found by
  `flags.n5e.n5ebNotes` = the N5eB world id). Everyone can read it (default Observer).
- One page per player, A-Z: "<Player> — What didn't translate". Per character:
  - what it is now in 4.0 (level, class, subclass, clan) and what it was in N5eB;
  - Still to do: no 4.0 class / subclass / clan (with a link to Classes & Origins), the clan setup, the level-up
    picks left open (as recorded at import);
  - what didn't translate by category: Jutsu, Feats, Items, Backgrounds, Class Mods, Class and clan features,
    Third party. Each heading is a button that opens the 4.0 Compendium Browser on that category (Jutsu → Jutsu,
    Feats / Class Mods / features → Features & Feats, Items → Equipment, Backgrounds → Classes & Origins, Third party →
    the browser's first tab);
  - Original picks: the N5eB level-up record by level, or a line saying N5eB didn't record one.
- GM page (GM only): characters with no player, NPCs and summons with their text features, the N5eB world items by
  category (kept on the journal's flags for later rewrites).
- Data: every actor in the world with `flags.n5e.n5ebImport` (MIG1c), owners by the new world's users.

## Tests
- tests/mig1d.test.mjs: pages per player and GM page, headings, browse links with counts, still-to-do lines,
  original picks, missing class/clan, escaping, category tabs are real browser tabs, notes data from a converted
  actor and an NPC.

## Progress log
- 2026-12-28 Claude: built MIG1d (0.121.0-alpha.1). In-game testing by King.
