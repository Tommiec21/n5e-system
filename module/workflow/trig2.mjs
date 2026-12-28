/**
 * TRIG2 (COMBO1b): fire the new trigger events from Foundry's document hooks (rules/triggers.mjs decides
 * which elements fire). Conditions and effects: on the client of the user who made the change (so one client
 * fires). End of round and end of combat: the active GM, for every combatant.
 *   conditionApplied / conditionEnded   a condition effect or a state (spec.condition = its key)
 *   effectCreated / effectEnded         any other Active Effect (Amps included; an effect ending by expiry too)
 *   roundEnd                            when the combat's round goes up
 *   combatEnd                           when a started combat is deleted
 * Triggers fired by a trigger (an inflict on conditionApplied) are not fired again (depth guard).
 */
let depth = 0;

/** The condition or state key of an effect, or null for other effects. */
export function conditionKeyOf(effect) {
  if ( effect?.type === "condition" && effect.system?.key ) return effect.system.key;
  const statuses = [...(effect?.statuses ?? [])];
  return statuses.length && effect?.type !== "amp" ? statuses[0] : null;
}

async function fire(actor, event, spec = {}) {
  if ( !actor || depth > 1 ) return;
  depth++;
  try { await (await import("./triggers.mjs")).fireTriggers(actor, event, { spec }); }
  catch (error) { console.warn(`n5e | trigger ${event}`, error); }
  finally { depth--; }
}

export function registerTrig2() {
  const onEffect = which => (effect, options, userId) => {
    if ( userId !== game.user.id || !(effect?.parent instanceof Actor) ) return;
    const key = conditionKeyOf(effect);
    if ( key ) void fire(effect.parent, which === "create" ? "conditionApplied" : "conditionEnded", { condition: key });
    else void fire(effect.parent, which === "create" ? "effectCreated" : "effectEnded", { effect: effect.name });
  };
  Hooks.on("createActiveEffect", onEffect("create"));
  Hooks.on("deleteActiveEffect", onEffect("delete"));
  Hooks.on("updateCombat", (combat, change) => {
    if ( !game.users.activeGM?.isSelf || !("round" in (change ?? {})) || !(combat.round > 1) ) return;
    for ( const c of combat.combatants ) void fire(c.actor, "roundEnd", { round: combat.round - 1 });
  });
  Hooks.on("deleteCombat", combat => {
    if ( !game.users.activeGM?.isSelf || !combat.started ) return;
    for ( const c of combat.combatants ) void fire(c.actor, "combatEnd", {});
  });
}
