import { createReactionDispatcher } from "./reaction-dispatch.mjs";
import { openReactionWindow, waitForReactionWindow, askReactionLocally } from "./reactions.mjs";
import { damageSourceVisibility } from "../canvas/visibility.mjs";
import { authoredReactionOffers, allyReactionOffers } from "../rules/authored-reactions.mjs";
import { createReactionChain } from "./reaction-chain.mjs";
import { reactionWindowsOn } from "../rules/reaction-prompts.mjs";

const combatStamp = () => game.combat?.started ? `${game.combat.id}:${game.combat.round}:${game.combat.turn}` : null;
/**
 * Whoever applies the damage resolves reactions (dnd5e parity: the GM for NPCs, owners for their
 * characters). An owner applying to their own creature is asked directly; the GM applying to a
 * player's creature opens a whispered window for that player.
 */
const askOwner = (actor, item, options) => {
  const playerOwned = game.users.some(u => !u.isGM && u.active && actor.testUserPermission(u, "OWNER"));
  if ( game.user.isGM && game.users.activeGM?.isSelf && playerOwned ) return openReactionWindow(actor, item, options);
  return { local: askReactionLocally(actor, item, options) };
};
const dispatcher = createReactionDispatcher({
  authority: () => true,
  stamp: combatStamp, open: askOwner, wait: window => window.local ?? waitForReactionWindow(window)
});

dispatcher.register("authored-damage", {
  events: ["beforeDamage"], priority: 50,
  offer(actor, { data, message }) {
    return authoredReactionOffers(actor, { combat: !!combatStamp(), instances: data.instances, ignoreDR: !!data.ignoreDR, genjutsu: !!data.genjutsu,
      visibility: () => damageSourceVisibility(actor, message) });
  },
  async prepare(actor, { terms, label }) {
    const roll = terms.reduction ? (await (await import("../dice/advantaged.mjs")).rollFormula(actor, terms.reduction, { title: `${actor.name}: ${label}`, kind: "dice", type: "dice", cancellable: false })).roll : null;
    if ( roll && (!Number.isFinite(roll.total) || roll.total < 0) ) throw new Error("Reaction reduction must be a finite nonnegative number.");
    const update = {};
    if ( terms.cost ) update[`system.resources.${terms.pool}.value`] = actor.system.resources[terms.pool].value - terms.cost;
    if ( terms.spendReaction ) update["flags.n5e.economy.reaction"] = true;
    return { flatReduction: roll?.total ?? 0, multiplier: terms.multiplier, update, roll, label };
  }
});

// ENG1c: a nearby creature's reaction that protects the damaged one (recipe `ally`). Its owner is asked;
// it pays the cost and spends its reaction; the damaged creature's damage changes.
dispatcher.register("authored-ally-damage", {
  events: ["beforeDamage"], priority: 40,
  offer(actor, { data }) {
    const mine = actor.getActiveTokens?.()[0];
    if ( !mine || !canvas?.ready ) return [];
    const others = [];
    for ( const token of canvas.tokens.placeables ) {
      if ( !token.actor || token.actor === actor ) continue;
      const distance = canvas.grid.measurePath([mine.center, token.center]).distance;
      others.push({ actor: token.actor, distance });
    }
    return allyReactionOffers(actor, { combat: !!combatStamp(), instances: data.instances, ignoreDR: !!data.ignoreDR, genjutsu: !!data.genjutsu, others });
  },
  async prepare(actor, { terms, label, reactor }) {
    const roll = terms.reduction ? (await (await import("../dice/advantaged.mjs")).rollFormula(reactor, terms.reduction, { title: `${reactor.name}: ${label}`, kind: "dice", type: "dice", cancellable: false })).roll : null;
    if ( roll && (!Number.isFinite(roll.total) || roll.total < 0) ) throw new Error("Reaction reduction must be a finite nonnegative number.");
    const spend = {};
    if ( terms.cost ) spend[`system.resources.${terms.pool}.value`] = reactor.system.resources[terms.pool].value - terms.cost;
    if ( terms.spendReaction ) spend["flags.n5e.economy.reaction"] = true;
    // The reactor pays after the damage is validated (apply-damage.mjs), so the offer is still valid then.
    return { flatReduction: roll?.total ?? 0, multiplier: terms.multiplier, update: {}, roll, label, reactorUpdate: { actor: reactor, update: spend } };
  }
});

export const registerReaction = (id, adapter) => dispatcher.register(id, adapter);
export const listReactions = () => dispatcher.list();
export async function chooseReaction(actor, event, context) {
  if ( !["beforeDamage", "successfulHit"].includes(event) ) throw new Error("This reaction timing is manual. Automation supports successful hits and rolled damage only.");
  if ( !reactionWindowsOn() ) return null;
  // Surprised: no Reactions until the end of its first turn (POS1).
  if ( actor?.statuses?.has("surprised") && !actor.flags?.n5e?.surpriseDone ) return null;
  return dispatcher.choose(actor, event, context);
}
export const resolveReactionChain = createReactionChain({ choose: chooseReaction, authority: () => !!game.users.activeGM?.isSelf });
