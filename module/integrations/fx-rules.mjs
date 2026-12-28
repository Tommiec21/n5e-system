/**
 * FX1 (SMALL1, King 2026-12-28): optional Dice So Nice and Sequencer support. Pure parts.
 *   Dice So Nice: d20s of jutsu and discipline rolls use a colour set per discipline.
 *   Sequencer: a jutsu (or any item) can name an animation (item sheet, Description tab: flags.n5e.fx
 *   {file, mode}), played when it is cast: "projectile" from the caster to each target, "target" on each
 *   target, "self" on the caster.
 */
export const DISCIPLINE_DICE = Object.freeze({
  nin: { name: "n5e-nin", description: "N5e Ninjutsu", foreground: "#ffffff", background: "#1f5fa8", edge: "#123c6b", outline: "#0b2342" },
  gen: { name: "n5e-gen", description: "N5e Genjutsu", foreground: "#ffffff", background: "#6b3fa0", edge: "#45276a", outline: "#2a173f" },
  tai: { name: "n5e-tai", description: "N5e Taijutsu", foreground: "#ffffff", background: "#b23a2c", edge: "#76251c", outline: "#46150f" },
  buki: { name: "n5e-buki", description: "N5e Bukijutsu", foreground: "#1e1b18", background: "#c9a227", edge: "#8a6d14", outline: "#4d3d0a" }
});

/** The Dice So Nice colour set for a roll's scope (nin | gen | tai | buki), or null. */
export const diceColorset = scope => DISCIPLINE_DICE[scope]?.name ?? null;

export const FX_MODES = Object.freeze({ projectile: "From the caster to each target", target: "On each target", self: "On the caster" });

/**
 * What to play for a cast: [{at, to?}] (token ids), or [] when nothing should play.
 * @param {{file?: string, mode?: string}} fx
 * @param {string|null} casterId     the caster's token id on this scene
 * @param {string[]} targetIds       target token ids on this scene
 */
export function fxPlan(fx, casterId, targetIds = []) {
  const file = String(fx?.file ?? "").trim();
  if ( !file ) return [];
  const mode = FX_MODES[fx?.mode] ? fx.mode : "projectile";
  if ( mode === "self" ) return casterId ? [{ file, at: casterId }] : [];
  if ( mode === "target" ) return targetIds.map(t => ({ file, at: t }));
  if ( !casterId ) return targetIds.map(t => ({ file, at: t }));
  return targetIds.length ? targetIds.map(t => ({ file, at: casterId, to: t })) : [{ file, at: casterId }];
}
