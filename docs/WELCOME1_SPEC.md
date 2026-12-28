# WELCOME1: "What's included" splash screen and guide

King 2026-12-28: "a comprehensive 'What is included' Splash screen that pops up and auto opens a note. This splash
screen should give a general and in-depth overview of the N5e 4.0 system and all of its features, bullet point by
bullet point, covering all player side features."

## W1 Splash screen
- A window that opens by itself when a user joins the world.
- Contents: the N5e 4.0 title and version, a short "What is N5e 4.0" paragraph, and one line per feature area
  (the sections below), each a link to its page in the guide.
- Buttons: Open the full guide · What's new in this version (the CHANGELOG entries since the user last saw the splash)
  · Report a bug or request · Close.
- A "Don't show this again until the next update" checkbox (per user).
- Also opened from the settings sidebar (an "N5e Guide" button) at any time.
- When it opens, the guide note opens beside it.

## W2 The guide note: "N5e 4.0: What's Included"
A journal entry, one page per area, bullet point by bullet point, player side only (GM tools left out):
1. Welcome: what N5e 4.0 is, how to use this guide, where to get help.
2. Making a character: starting ability scores, clan setup, background, class, the level-up window, Level History,
   XP and milestones, feats and prerequisites.
3. The character sheet: the sheet designs (Shinobi Dossier default and the others), tabs, edit mode, Notes,
   class and clan resources, Will of Fire.
4. Rolling: the roll dialog with editable math, the breakdown, dice bonuses, bonus after the roll, @Check/@Save/@Damage links.
5. Combat: action cards, attacks and saves per target, damage and Undo, crits, resistances, positioning, Skill Actions,
   stances, Combo and Finisher, Jutsu Clash, concentration.
6. Reactions: reaction mode, the target prompt, the Yes list, one-card record.
7. Jutsu: learning through the Jutsu Browser, Class and Bonus Jutsu, Hijutsu, the cast window, chakra cost and
   upkeep, multi-discipline, upcasting, keywords, Moldings, Genjutsu Stimuli and Unaware.
8. Amps, conditions and states: Amp cards, Amp limits (Rule of 3's, Singleton), ranked conditions, trying to end
   a condition, states, the effects panel.
9. Weapons, items and ryo: Bukijutsu weapon groups and keywords, Unarmed Strike, ammo die, equipment, giving ryo.
10. Summons and clones.
11. Rests and recovery.
12. The action HUD: the six layouts (radial default), the Smart hotbar, tabs and action types, End turn.
13. Quick Reference and the Compendium Browser.
14. Keyboard and accessibility: every keybinding, keyboard use, where to change keys.
15. Reporting bugs and requests.
16. Coming from N5eB: what the world import carries over and the Conversion Notes.
- Every bullet is checked against the system as built (no feature listed that isn't in).
- Every release that adds a player feature also adds its bullet (the release checklist gets this step).

## King's answers (2026-12-28)
- Q-W1: each new version (first join after every update), with the per-user checkbox.
- Q-W2: both: the system compendium (N5e 4.0 Guide) and a world journal copy the active GM makes and refreshes on each update.

## Progress log
- 2026-12-28 Claude: built WELCOME1 (0.127.0-alpha.1). Guide source docs/guide/*.md → tools/guide/build-guide.mjs → packs/_source/guide. welcome1 tests passed on attempt 1.
