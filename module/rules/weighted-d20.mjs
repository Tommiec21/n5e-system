/**
 * Weighted enemy d20 (King 2026-12-31). For enemy Elite and Solo adversaries, when the GM turns it on:
 * 1 = 5%, 2-3 = never, 4-8 = 5% each, 9-20 = 70% together (about 5.83% each, natural 20 included). Pure.
 */
export const WEIGHTED_CLASSES = Object.freeze(["elite", "solo"]);

/** A face from a uniform number in [0, 1). */
export function weightedFace(u) {
  if ( u < 0.05 ) return 1;
  if ( u < 0.30 ) return Math.min(8, 4 + Math.floor((u - 0.05) / 0.05));
  return Math.min(20, 9 + Math.floor((u - 0.30) / (0.70 / 12)));
}

/** Does this actor roll weighted dice? Enemy adversaries only, not player-controlled allies. */
export function rollsWeighted(actor) {
  const s = actor?.system;
  return actor?.type === "npc" && s?.details?.build === "adversary" && !s.allied && WEIGHTED_CLASSES.includes(s.details.class);
}
