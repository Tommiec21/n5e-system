# HUD1 — N5e token action HUD

Status: **HUD1a and HUD1b built (0.115.0-alpha.1): all six layouts.**
Plan: Claude Docs "Plan: closing N5e's gaps" (batch 3). Mockups: Design canvas "N5e token action HUD layouts" (A–F).

## King's direction (2026-12-24)

- Build the HUD layouts and their functionality.
- The HUD loads during combat. Outside combat a player opens it from a button that appears around their token when they click it.
- Each HUD's look matches the character's sheet design (Default, Dossier, Classic, Glass, Ink, Scroll, One UI).

## Decisions taken for the build (open to King's change)

- **Who:** characters the user owns (Q-G3, NPCs, still open; NPCs come later if King wants them).
- **When:** in a started combat, for the controlled token when it is a combatant (client setting "Open the action HUD in combat", default on). Any time: the N5e button (hand icon) in the token's right-click HUD's left column opens or closes it; an opened-by-hand HUD stays until closed.
- **Layout:** each user's client setting "Token action HUD layout". HUD1a: A Command bar, C Side dock, D Smart hotbar, F Dossier strip. HUD1b: B Hand-sign radial and E Scroll fan (they follow the token on the canvas).
- **Theme:** the root carries the character's sheet-design classes (`n5e-v2 n5e-design-<id>`), so the design's tokens (colours, fonts) apply; Glass also takes each user's accent and blur.
- **Options:** the Combat tab's own pills (combatVM): same costs, tooltips, dimming and use path (jutsu → cast dialog, weapons → attack, features → use, core and skill actions). The dock groups them by cost (Action, Bonus, Reaction, Free & special); the hotbar orders them strikes, jutsu, features, items, core actions, 10 a page.
- **Controls:** turn economy toggles (as the Combat tab), End turn on your own turn, open sheet, close.
- Hotbar number keys are not bound in HUD1a (Foundry's macro bar owns 1–0); keybindings come with A11Y1.

## Progress log

- 2026-12-24 Claude: HUD1a built (0.114.0-alpha.1): view model, controller, template, styles, settings, token-HUD button; layouts A, C, D, F.
- 2026-12-24 King: Amps one chip each, time in rounds (1 round = 6 s); hotbar pills at the sheet's size; build the scroll fan and radial; every layout uses the Shinobi Dossier sheet's formatting.
- 2026-12-24 Claude: HUD1b built (0.115.0-alpha.1): radial (placed on the token, follows pans and moves), scroll fan (cards by cost), Dossier formatting (band, stat boxes, meters, brush heads) in all layouts with each design's colours and fonts.
- 2026-12-24 King: the character panel shows class and clan resources. Claude: built (0.115.1-alpha.1), from the sheet rail's resource pools.
- 2026-12-24 King: every layout gets the other tabs and action types; Class, Clan and Jutsu under their own tabs; End turn in the Command bar; Dossier strip as compact as the mockup. Claude: built (0.115.2-alpha.1).
- 2026-12-24 King: pills still thicker than the sheet's. Claude: fixed (0.116.1-alpha.1): the action-type buttons' class (cost) restyled the pills' cost; HUD pills now use the window's font size and line height.
- 2026-12-24 King: the Smart hotbar doesn't look like its mockup. Claude: rebuilt to mockup D (0.116.2-alpha.1): slim meter row, ten equal tiles (key, name, tag), chip row.
