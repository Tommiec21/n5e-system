# QRY1: Foundry v13 queries (dropped)

Plan line: "Reaction prompts and owner requests sent through Foundry v13's own query system."
King 2026-12-28: "Begin work on the next Medium size Batch."

## How it works today
- **Player → GM requests** (18 kinds: summoning Allied NPCs, rations, giving items and ryo, loot and merchants,
  conditions and Amps on creatures you don't own, reaction answers, social results, ...): the player writes the
  request into a flag on a character they own. Foundry tells the GM's client which user made that change, so the
  GM checks the request really came from an owner before running it (module/automation/owner-intents.mjs).
- **Reaction prompts:** every client sees the attack card; each player's client opens their own prompt from it.
  Answers are written on the card (author or GM) or sent as a request above.

## The finding
- Foundry v13 queries call a handler with only the data and a timeout: `handler(queryData, {timeout})`. The
  receiving client is **not told who sent the query** (Foundry wiki "Sockets", v13; confirmed by module authors
  reading the v13 source). Players may query any user by default (QUERY_USER permission).
- So a request sent as a query can't be checked against its sender: any player could ask the GM's client to
  move another player's items or ryo, summon, or put conditions on creatures, as if they owned them.
- The flag path is slower (two small database writes per request) but authenticated. That is why it was built
  this way.

## Options
- **A. Narrow QRY1** (one release): use queries only where the sender doesn't need checking:
  - reaction prompts sent straight to the answering player (the prompt opens even if their chat isn't showing
    the card; Foundry's timeout ends it as No);
  - GM roll requests sent straight to each player's client as a prompt, as well as the chat card.
  Player → GM requests stay on the checked flag path.
- **B. Drop QRY1** and move to ROLLINFO1. Everything already works through the checked path.
- **C. Full switch** to queries, accepting that the GM can't verify who sent a request. Not recommended.

## Progress log
- 2026-12-28 Claude: spec written; nothing built. Waiting for King's choice.
- 2026-12-28 King: "Drop it, start ROLLINFO1". QRY1 is dropped; requests stay on the checked flag path.
