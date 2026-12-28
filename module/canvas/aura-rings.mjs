/**
 * AURA2 (SMALL1): draw each token's active auras and zones as rings (rules/aura-rings.mjs). The ring is a
 * child of the token, so it moves with it and shows only where the token can be seen. Client setting
 * "Show aura rings" (on by default). Colours: green affects allies, red enemies, blue everyone; each
 * ring's name, radius and who it affects shows when hovering the token (tooltip on its border).
 */
import { auraRings } from "../rules/aura-rings.mjs";

const KEY = "n5eAuraRings";
const show = () => { try { return game.settings.get("n5e", "showAuraRings") !== false; } catch { return true; } };

function auraEffects(actor) {
  return (actor?.effects ?? []).filter(e => !e.disabled && e.flags?.n5e?.aura).map(e => ({ name: e.name, aura: e.flags.n5e.aura }));
}

/** Draw (or clear) one token's rings. */
export function drawAuraRings(token) {
  if ( !token || token.destroyed ) return;
  const rings = show() && token.actor ? auraRings(auraEffects(token.actor), canvas.dimensions?.distancePixels ?? 0) : [];
  let g = token[KEY];
  if ( !rings.length ) {
    if ( g && !g.destroyed ) g.destroy();
    token[KEY] = null;
    return;
  }
  if ( !g || g.destroyed ) {
    g = new globalThis.PIXI.Graphics();
    g.eventMode = "none";
    token[KEY] = g;
    token.addChildAt(g, 0);
  }
  g.clear();
  const cx = token.w / 2, cy = token.h / 2;
  for ( const r of rings ) {
    g.lineStyle({ width: 3, color: r.colour, alpha: 0.85 });
    g.beginFill(r.colour, 0.07);
    g.drawCircle(cx, cy, r.radius);
    g.endFill();
  }
  token.n5eAuraLabels = rings.map(r => r.label);
}

function redrawActor(actor) {
  for ( const t of actor?.getActiveTokens?.() ?? [] ) drawAuraRings(t);
}

/** Called once from n5e.mjs. */
export function registerAuraRings() {
  Hooks.on("refreshToken", token => drawAuraRings(token));
  Hooks.on("canvasReady", () => { for ( const t of canvas.tokens?.placeables ?? [] ) drawAuraRings(t); });
  for ( const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) {
    Hooks.on(hook, effect => { if ( effect?.flags?.n5e?.aura || hook !== "updateActiveEffect" ) redrawActor(effect?.parent); });
  }
  Hooks.on("n5e.auraRingsSetting", () => { for ( const t of canvas.tokens?.placeables ?? [] ) drawAuraRings(t); });
}
