/**
 * FX1 (SMALL1): Dice So Nice colour sets per discipline and Sequencer animations for jutsu (integrations/
 * fx-rules.mjs). Both optional: nothing happens without the module, and each has a client setting.
 * Listens to the HOOK1 hooks n5e.preRollMessage and n5e.jutsuCast.
 */
import { DISCIPLINE_DICE, diceColorset, fxPlan } from "./fx-rules.mjs";

const setting = key => { try { return game.settings.get("n5e", key) !== false; } catch { return true; } };

export function registerFx() {
  Hooks.once("diceSoNiceReady", dice3d => {
    for ( const c of Object.values(DISCIPLINE_DICE) ) {
      try { dice3d.addColorset({ ...c, category: "N5e", texture: "none", material: "plastic" }); }
      catch (error) { console.warn("n5e | Dice So Nice colour set", error); }
    }
  });
  Hooks.on("n5e.preRollMessage", (roll, spec) => {
    if ( !game.dice3d || !setting("diceSoNiceDisciplines") ) return;
    const colorset = diceColorset(spec?.scope === "buki" ? "buki" : spec?.scope);
    if ( !colorset ) return;
    for ( const die of roll?.dice ?? [] ) die.options = { ...die.options, colorset };
  });
  Hooks.on("n5e.jutsuCast", (actor, item, message) => {
    if ( !globalThis.Sequence || !game.modules.get("sequencer")?.active || !setting("sequencerJutsu") ) return;
    const fx = item?.flags?.n5e?.fx;
    if ( !fx?.file ) return;
    const caster = actor?.getActiveTokens?.()[0] ?? null;
    const targets = [...(game.user.targets ?? [])].filter(t => t.scene === canvas.scene || t.document?.parent === canvas.scene);
    const steps = fxPlan(fx, caster?.id ?? null, targets.map(t => t.id));
    if ( !steps.length ) return;
    try {
      const seq = new globalThis.Sequence();
      for ( const s of steps ) {
        const at = canvas.tokens.get(s.at);
        const e = seq.effect().file(s.file).atLocation(at);
        if ( s.to ) e.stretchTo(canvas.tokens.get(s.to));
        else e.scaleToObject(1.5);
      }
      seq.play();
    } catch (error) { console.warn(`n5e | Sequencer animation for ${item.name}`, error); }
  });
}
