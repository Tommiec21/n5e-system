# PF2E2: closing the remaining PF2e gaps (approved)

King 2026-12-28: from the remaining gaps in docs/PF2E_PARITY_REVIEW.md, "The rolls, Damage and Effects/Items are good
ideas. Build a development plan for this." Left out: attacks as data, vision automation, stacking by bonus type.
Checked against the code at 0.131: the damage dialog with a tick per part already exists (ROLL1b), so it's not here.

Every rule element below is authored like the existing ones (effect editor, Advanced JSON row first), shown in plain
language on the effect, and runs from data, never from a feature's name or text.

## Batches (in build order)

| # | Batch | What it adds | Size |
|---|---|---|---|
| 1 | **ROLL2** | Substitute roll; one-use elements | S |
| 2 | **DMG2** | Change damage as it's dealt; exceptions to resistances and immunities; reroll damage | M |
| 3 | **EFF2** | Tracked item grants; choice prompts; fast healing and regeneration; hidden effects | M |
| 4 | **TOKEN1** | Effects that change the token's light, image or name | S |
| 5 | **IDENT1** | Identifying unknown items | S |
| 6 | **TRADE1** | Trade window between players | S |
| 7 | **ITEMHP1** | Item HP, hardness and broken items | M |
| 8 | **AFFL1** | Afflictions: poisons and diseases with onset and stages | M |
| 9 | **FORM1** | Transformations (battle forms) | L |

S is one release, M two or three, L four or more.

## 1. ROLL2: rolls
- **`substituteRoll`**: "treat the d20 as {value}" on matching rolls (selector and conditions as for `modifier`).
  - Required: the roll uses the value. Optional: the roll dialog offers it as a choice.
  - The card and roll inspector show the substitution ("d20 counted as 10: Calm Mind").
- **One use (`once: true`)** on `modifier`, `advantage`, `disadvantage`, `degreeShift`, `substituteRoll`, `reroll`,
  `critRange`: after the first matching roll, it's spent (Q-P1 decides what "spent" removes).
- Tests: substitution math, required vs offered, spent after one roll, not spent by a roll it doesn't match.

## 2. DMG2: damage
- **`damageAlteration`**: changes damage your attacks and jutsu deal, by selector: change the type ("fire becomes
  lightning"), change the die size, or add a keyword to the damage. Shown on the damage card and in the inspector.
- **Exceptions on resistances, immunities and vulnerabilities**: each can list exceptions by damage keyword or
  source keyword: "resistant to slashing except from Bukijutsu", "immune to fire except Fire Release Hijutsu".
  Apply damage checks the source's keywords; the step trace says why it did or didn't apply.
- **Reroll damage**: a button on the damage card (Q-P2 decides who may use it). A new roll replaces the old one on
  the action card, as Will of Fire rerolls do; the old roll is kept struck through. An effect element `rerollDamage`
  lets features grant it.
- Tests: type change before resistances, exceptions by keyword, reroll replaces and keeps the record.

## 3. EFF2: effects and items
- **`grantItem`**: grants another item while the source is owned; the granted item is linked and removed with its
  granter; it can carry preset choices. Class, clan and background grants keep working as they are; new content
  uses the element.
- **`choiceSet`**: asks the owner a choice when the item is added (from a list, from items of a type, or from
  keywords), stores it on the item, and other elements use it as `{choice}` (for example a resistance to the chosen
  damage type). The choice shows on the item and can be changed in Level History.
- **`fastHealing` and `regeneration`**: heal X at the start of your turn. Regeneration also keeps you from dying while
  it works, and lists damage types that stop it for a round.
- **Hidden effects**: a GM-only "hidden" switch on an effect. Players see "Unknown effect" on the sheet, HUD and
  effects panel; its changes still apply. The GM can reveal it.

## 4. TOKEN1: effects that change the token
- **`tokenLight`** (radius, colour, animation), **`tokenImage`** (image, scale), **`tokenName`** (name shown) while
  the effect is active; the token returns to what it was when the effect ends. The highest-priority effect wins.

## 5. IDENT1: identifying unknown items
- Any item can be unidentified: an unknown name, image and description shown to players (scrolls keep their own).
- An **Identify** action: the skill check and DC by item rank (the scroll identify DCs, extended to other items);
  success reveals the item to the party. The GM can reveal or hide any item.

## 6. TRADE1: trade window
- One player opens a trade with another: each side puts in items and ryo, both press Accept, then the exchange runs
  through the existing give path (the GM's client completes it). Changing an offer clears both Accepts.

## 7. ITEMHP1: item HP and breaking
- Items get HP, hardness and a broken threshold (by rank and material; Fortified adds hardness).
- Damage to an item: hardness first, then HP. Broken and destroyed states, with what broken does to weapons and
  armour (Q-P3). Repair as a downtime action.

## 8. AFFL1: afflictions
- An affliction (poison, disease) on an item or jutsu: save type and DC, onset, a list of stages (each with
  conditions, damage, effects and a duration), the save interval, and the maximum stage.
- Each interval: a save moves the stage down (success), up (failure) or two steps on a critical. Stage 0 ends it.
- The effects panel shows the stage and the time to the next save. Envenomed stays the condition it is (Q-P3).

## 9. FORM1: transformations
- A **battle form** effect: replaces AC, size, speed, senses, attacks (granted strike items), some ability
  modifiers and the token image while active; your own values come back when it ends.
- Choices about what you keep (jutsu, items, HP) are set per form. Built in stages: stats, then attacks, then the
  token and sheet display.

## King's answers (2026-12-28)
- Plan and build order approved; start with ROLL2.
- Q-P1: a spent one-use element turns off only that element; the rest of the effect stays.
- Q-P2: whoever rolled the damage (and the GM) may reroll it from the damage card; no `rerollDamage` element needed.
- Q-P3: ITEMHP1 and AFFL1 wait for King's N5e rules; not built until then.

## Progress log
- 2026-12-28 Claude: plan written; nothing built.
- 2026-12-28 Claude: ROLL2 built (0.132.0-alpha.1): substituteRoll (required or offered), `uses: N` on an effect's or item's own elements (flags.n5e.spent), plain language, inspector. roll2 tests passed on attempt 1.
- 2026-12-29 King: "Build all of this in one go if possible and deploy." Claude built DMG2, EFF2, TOKEN1, IDENT1, TRADE1 and FORM1 together (0.133.0-alpha.1). pf2e2 tests: attempt 1 failed (a stand-in creature in the test lacked fields), attempt 2 passed. Simplifications: regeneration doesn't stop dying (only its stoppedBy types); choices can't be changed later from Level History; a damage reroll doesn't re-apply maximizeAfter; hidden effects show on the sheet, HUD and effects panel as Unknown effect.
