# QREF1 — Quick Reference window

Status: **built (0.116.0-alpha.1).**

## King's direction (2026-12-24)

- For players who get overwhelmed quickly (modelled on the sheet King made for his wife): a small window listing every feature with its name and a very simple line of what it does, its damage and conditions. Imitate the intent of King's old lines, not their wording.
- Q-S1: it opens from both the HUD and the character sheet.
- Q-S2: each item gets an optional Quick summary line that replaces the automatic one.

## Build

- `system.quickSummary` on every item (Description tab, "Quick summary"; the automatic line shows in grey when it's empty).
- Automatic line (rules/quick-summary.mjs) from the item's activities: attacks, damage, healing, saves and what a failed save inflicts, conditions, movement, summons, checks; else the description's first sentence.
- Window (applications/quick-ref.mjs, templates/hud/quick-ref.hbs): tabs All, Strikes, Class, Clan, Feats, Ninjutsu, Genjutsu, Taijutsu, Bukijutsu, Items; each row = name (click to use), rank · activation · cost, the line, and a book button that opens the item. Passive features are listed but not clickable. Theme: the character's sheet design, Dossier formatting.
- Buttons: book icon on the HUD band; "Quick Ref" on every sheet design's header.

## Progress log

- 2026-12-24 Claude: built (0.116.0-alpha.1).
