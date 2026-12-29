/** TOKEN1: the active GM keeps each token's light, image and name in step with its actor's effects. */
import { tokenOverrides, tokenUpdate } from "../rules/token-effects.mjs";
import { ruleSources } from "../rules/elements.mjs";

const G = () => globalThis.game;

export async function syncTokens(actor) {
  const g = G();
  if ( !actor || !g.user?.isGM || (g.users?.activeGM && g.users.activeGM !== g.user) ) return;
  const overrides = tokenOverrides(ruleSources(actor));
  for ( const token of actor.getActiveTokens?.(false, true) ?? [] ) {
    const u = tokenUpdate(token, overrides);
    if ( !u ) continue;
    if ( u["flags.n5e.tokenOriginal"] === null ) { delete u["flags.n5e.tokenOriginal"]; u["flags.n5e.-=tokenOriginal"] = null; }
    await token.update(u);
  }
}

const relevant = doc => (doc?.flags?.n5e?.rules ?? []).some(e => ["tokenLight", "tokenImage", "tokenName"].includes(e?.key));
const actorOf = doc => (doc?.parent?.documentName === "Actor" ? doc.parent : doc?.parent?.parent?.documentName === "Actor" ? doc.parent.parent : null);

/** Called once (init). */
export function registerTokenEffects() {
  for ( const type of ["Item", "ActiveEffect"] ) for ( const hook of ["create", "update", "delete"] ) {
    Hooks.on(`${hook}${type}`, (doc, changes) => {
      const toggled = hook === "update" && (changes?.disabled !== undefined || changes?.flags?.n5e?.ruleToggle !== undefined);
      if ( relevant(doc) || toggled ) void syncTokens(actorOf(doc)).catch(error => console.warn("n5e | token effects", error));
    });
  }
}
