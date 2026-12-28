# REACT1: the target's reaction step, and one card for the whole exchange

King 2026-12-22: "review the results card that populates in the chat window when a user declares an attack or casts a Jutsu and creatures are targets via AC or saving throws ... The goal of this is to consolidate all actions reactions, and linked effects into a single card so it's easy to track what happened and why."

This is the target-side reactions batch King set aside on 2026-11-14 (Q-CD10: "target-side reaction features go to a later batch").

Status: **approved (2026-12-22); building.**

## King's order

1. An attack is declared, or a saving throw is asked for.
2. Each target gets a pop-up: "X is attacking you" / "X cast Y, which forces a Z saving throw. Do you have something to react with, or that triggers with no reaction?" Yes / No.
3. **No:** the pop-up closes.
   - Attack: the roll is compared with the target's AC.
   - Save: the target's save window opens (with the usual extra-modifier rows), then damage and effects are applied.
4. **Yes:** a list of the target's features and jutsu opens. Single click reads one; double click uses it and posts it.
5. Everything is recorded in the original attack or jutsu card: attack and save results, damage, and every reaction or triggered feature, with what it answered.

## What's there now

- **The action card (CARD1, CARD2):** one card per cast, attack or feature use. Rolls sit inside it, and each target has a row with its hit or save result and the damage applied. A player's save is rolled by its owner and written into the card through the GM.
- **Reaction windows (pilot, off by default):** they only open for a few automated reactions, after a hit or when damage is applied (Deflection, Uncanny Dodge, configured damage reactions). The owner decides; the GM's client applies the decision. They are posted as separate whispered messages; the card only shows their effect on damage.
- **Missing:**
  - a step for every target before the attack or save resolves;
  - a list of the target's own options;
  - the card waiting for each target's answer;
  - reactions recorded in the card.

## The plan

### R1 The incoming prompt
- Each target's owner gets a pop-up when an attack or save is declared against it. The GM answers for NPCs and for creatures with no connected owner.
- **The text:**
  - "Blood Dragon is attacking you with Bite (+4 to hit)."
  - or "Himari cast Fireball (C-Rank): Dexterity save, DC 15."
- **Yes / No**, plus the existing timeout (N5e Rules: reaction timeout); a timeout counts as No.
- **The card holds each target's row as "Waiting for Nagi…"** until that target answers. Other targets go on.

### R2 The reaction list (Yes)
- A window listing the target's options. See Q-R2 for which ones.
- Each entry shows its name, icon, activation (Reaction, No action, Bonus action) and cost.
- **Single click** shows its full text in the window. **Double click** uses it: a jutsu opens its cast window, and a feature posts its use, linked to the card.
- **Done** returns to the attack or save. **Nothing fits** counts as No.
- Each reaction used spends the creature's reaction (shown in the list), unless the entry says "No reaction".
- The automated reactions (Deflection, Uncanny Dodge) are entries in this list, with their automation kept.

### R3 Resolve
- **Attack:** compared with the target's AC as it stands after reactions (a Barrier or an AC boost counts).
- **Save:** the target's save window opens for its owner, with the extra-modifier rows; the GM rolls for NPCs.
- **Then damage and effects**, through the card's Apply as today.

### R4 One card
- Each target's row in the original card records, in order:
  - the prompt's answer;
  - each reaction or triggered feature used, by name, linking to its own card;
  - the attack against AC (or the save, with its total and tier);
  - the damage taken after DR, resistance and reactions;
  - the conditions and effects applied.
- A reaction's own roll (Deflection's reduction, a Barrier's hit points) shows under it in the row.
- The separate whispered reaction-window messages go away.

### R5 Settings
- A world rule the GM picks, **Reaction mode** (King 2026-12-22: both plans are GM toggles):
  - **Hit and damage windows** (the existing AGENTS.md plan): reaction windows only after a hit or on rolled damage, as the pilot does today.
  - **Target reaction prompts** (REACT1): the Yes/No prompt before every attack and forced save, the Yes list, and the one-card record.
  - **Off:** no reaction windows.
- The pilot's "Reaction decision windows" switch becomes the first option; worlds that had it on keep it.

## Questions

- **Q-R1 Who is asked:** every target including NPCs (the GM answers each NPC's prompt), or player characters only, with NPC reactions used by the GM from the card?
- **Q-R2 What the Yes list shows:** only options that can answer (Reaction or No-action features, jutsu cast as a Reaction, features that trigger on being attacked or forced to save), with a "show everything" toggle? Or every feature and jutsu the creature has?
- **Q-R3 Area jutsu with many targets:** prompt them all at once and resolve each as it answers? Or wait for every target, then resolve together?

## King's answers (2026-12-22)

- **Q-R1:** every target. NPC targets share one prompt: one prompt (to the GM) for the whole batch of targeted NPCs.
- **Q-R2:** every feature and jutsu, as pill buttons like the sheet's, in sections, then by rank, then alphabetical.
- **Q-R3:** resolve each target as soon as it answers; everything stays in the one card.

## Progress log
- 2026-12-22 King: target reaction step and one card. Claude: plan written.
- 2026-12-22 King: Q-R1 every target, NPCs in one shared prompt; Q-R2 all features and jutsu as pills, by section, rank, alphabetical. Q-R3 open.
- 2026-12-22 King: Q-R3 resolve each target as it answers, all in the same card. Plan approved; AGENTS.md reaction-scope line updated.
- 2026-12-22 King: both reaction plans (AGENTS hit/damage windows and REACT1 prompts) are GM-selectable modes.
- 2026-12-22 Claude: REACT1a built (0.113.0-alpha.1): Reaction mode setting (windows / prompts / off, legacy switch migrated), Yes/No prompts per user (GM batch), card waits per target, Done reacting, reactPrompt intent. Next: REACT1b Yes list (R2).
- 2026-12-28 Claude: REACT1b and REACT1c built as COMBO1a (0.123.0-alpha.1): Yes list window (applications/reaction-list.mjs), uses recorded on the card (react.used, reactUse intent), reaction cards stamped flags.n5e.reactionFor, Nothing fits = No, automated recipes applied on damage in prompt mode, live AC, save opens after No/Done.
