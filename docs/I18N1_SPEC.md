# I18N1: interface text in the language file (cut)

Plan line: "Interface text moved into `lang/en.json` so it can be translated." Size L (four or more releases).

## Where things stand
- `lang/en.json` holds 46 strings. No template uses Foundry's localize helper.
- Hard-coded interface text, roughly: about 1,350 strings in 107 templates (sheets 670, windows 460, effect editor 110,
  HUD 60, item sheets 45) and about 1,850 in 180 code files (chat cards, notifications, window titles, buttons),
  plus about 500 labels in the config registries (rules and settings, conditions, skills, keywords, damage types,
  equipment, jutsu).

## What changes for players
- Nothing in English: every screen reads the same. Text comes from `lang/en.json`, so a translator can add
  `lang/<language>.json` and the system shows that language when Foundry is set to it.

## Releases
- **I18N1a, foundations:** key naming (`N5E.<Area>.<Name>`); one helper for code (`t("N5E.…", {data})`) and the
  localize helper in templates; a check that fails when a changed template or code file adds new hard-coded text;
  then the N5e Rules panel and settings (about 100 labels and hints), keybindings, the welcome splash, report form.
- **I18N1b, sheets:** the six character sheet designs, the NPC sheet, item sheets, the effect editor.
- **I18N1c, windows:** action HUD, Quick Reference, effects panel, Compendium Browser, level-up, clan setup, Level
  History, roll dialog, roll inspector, rests, the other windows.
- **I18N1d, chat and messages:** chat cards (rolls, action cards, damage, conditions, Amps), notifications, errors.
- **I18N1e, registries:** display labels of conditions, states, skills, abilities, keywords, damage types, weapon
  properties, equipment and jutsu categories. Internal keys stay the same, so content and automation don't change.
- Each release: tests render each converted template and fail on a missing key; the guide is unchanged.

## Not in I18N1
- Compendium content (jutsu, features, items, their names and text): translating those is a separate job
  (usually through the Babele module).
- The player guide pages (`docs/guide`).
- Codex's files (Journal Desk and GM workspace): Codex converts those.

## King's answers (2026-12-28)
- Approved. Q-I1: English only, system ready for translators. Q-I2: compendium content left out.

## Progress log
- 2026-12-28 Claude: I18N1a built (0.130.0-alpha.1): tools/i18n (lib, convert-template, sync-registries, converted.json), module/i18n.mjs t(), Rules panel, settings, keybindings, splash, report form. i18n1a tests: attempt 1 failed (the test lacked Foundry's "checked" helper), attempt 2 passed.
- 2026-12-28 Claude: I18N1b built (sheets: 82 templates, 18 code files, tab labels as keys), NOT released. STOPPED under AGENTS.md: the NPC sheet tests (tests/npc-sheet.test.mjs, tests/npc1c.test.mjs, 8 tests) failed twice. Attempt 1: the tests' own Handlebars instance had no localize helper (fixed in the tests). Attempt 2 passed. Attempt 3 failed: "t is not a function": module/view-models/npc.mjs has a local `const t = sys.traits` (and `src.traits`) that hides the imported t() the converter added. Likely fix: import t under another name in files that already use a local `t` (and teach tools/i18n/convert-code.mjs to do that). Waiting for King. Branch wip/i18n1b.
- 2026-12-28 King approved a third attempt. Fix: converted code imports t as tr (6 converted files had a local t); converter updated. Other tests run locally; CI is attempt 3 for the NPC tests. Released as 0.131.0-alpha.1 if it passes.
- 2026-12-28 Claude: I18N1c NOT released; STOPPED under AGENTS.md. Five tests failed twice (local run, then CI): i18n1a "converted files have no hard-coded text", NT1 level-up wiring, PLAY2 level-up details panel, QREF1 rows, ROLLINFO1b magnifier. Process error: the local run showed them, but only the first 10 failures were printed, so they were missed before pushing. Likely causes: (1) the hard-coded text scanner counts words inside ${…} expressions (`${masteryLabel(t)}${rank ? …}`) as English: a scanner bug; (2) the four other tests look for English text in template or code source (e.g. /Learning for/), which is now a lang/en.json key. Likely fix: strip ${…} in hardCodedInCode; point those assertions at the keys or render the templates. main reverted to 0.131.0; the work is on wip/i18n1c. Waiting for King.
- 2026-12-28 King: I18N1 cut from the workload ("We will waste no more time on this"). I18N1a (0.130) and I18N1b (0.131) stay released; I18N1c is left unmerged on wip/i18n1c; I18N1d and I18N1e won't be built. Only the converted files keep the hard-coded text check (tools/i18n/converted.json).
