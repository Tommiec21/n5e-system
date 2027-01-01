/** Applies rules/weighted-d20.mjs to a roll's d20s before it is evaluated. The GM's setting is world-only. */
import { rollsWeighted, weightedFace } from "../rules/weighted-d20.mjs";

export function registerWeightedDice() {
  game.settings.register("n5e", "weightedEnemyDice", { name: "Weighted dice for Elite and Solo enemies",
    hint: "Their d20s never show 2 or 3 and land on 9 or higher 70% of the time. Nothing on the roll shows it.",
    scope: "world", config: true, type: Boolean, default: false });
}

const enabled = () => { try { return !!game.settings.get("n5e", "weightedEnemyDice"); } catch { return false; } };

/** Returns the same roll; its d20 terms draw weighted faces when this actor qualifies. */
export function weigh(roll, actor) {
  if ( !rollsWeighted(actor) || !enabled() ) return roll;
  for ( const die of roll.dice ?? [] ) {
    if ( die.faces === 20 ) die.randomFace = () => weightedFace(CONFIG.Dice.randomUniform());
  }
  return roll;
}

/** Initiative is rolled by the Combatant. */
export function weightedCombatant(Base) {
  return class extends Base {
    /** @override */
    getInitiativeRoll(formula) {
      return weigh(super.getInitiativeRoll(formula), this.actor);
    }
  };
}
