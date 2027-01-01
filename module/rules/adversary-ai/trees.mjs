/** Adversary AI: the default goal tree. A goal sets how options are weighted (score.mjs). Pure. */
import { selector, when, leaf } from "./tree.mjs";

const RETREAT_AT = { never: 0, quarter: 0.25, half: 0.5 };
const hurt = u => u.hp.max > 0 && u.hp.value <= u.hp.max / 2;
const has = (ctx, kind) => ctx.options.some(o => o.usable && o.kind === kind);

export const GOALS = Object.freeze({
  skip: { label: "Cannot act" },
  retreat: { label: "Pull back", weights: { heal: 2, buff: 1, damage: 0.4, control: 0.8 } },
  support: { label: "Help an ally", weights: { heal: 2.5, buff: 1.8, damage: 0.7, control: 0.9 } },
  control: { label: "Lock foes down", weights: { heal: 1, buff: 0.8, damage: 0.8, control: 2 } },
  protect: { label: "Hold the front", weights: { heal: 1, buff: 1.2, damage: 1, control: 1.3 } },
  ambush: { label: "Pick off a weak foe", weights: { heal: 0.8, buff: 1, damage: 1.5, control: 1 }, targeting: "weakest" },
  attack: { label: "Attack", weights: { heal: 0.8, buff: 0.8, damage: 1.5, control: 1 } }
});

export const DEFAULT_TREE = selector(
  when("It cannot act", c => c.self.incapacitated || c.self.hp.value <= 0, leaf({ goal: "skip" })),
  when("HP is at its retreat point", c => c.self.hp.value <= c.self.hp.max * RETREAT_AT[c.profile.retreat], leaf({ goal: "retreat" })),
  when("Supporter with a hurt ally and a way to help", c => c.self.role === "supporter" && c.allies.some(hurt) && (has(c, "heal") || has(c, "buff")), leaf({ goal: "support" })),
  when("Controller with a way to inflict conditions", c => c.self.role === "controller" && has(c, "control"), leaf({ goal: "control" })),
  when("Defender with allies to cover", c => c.self.role === "defender" && c.allies.length > 0, leaf({ goal: "protect" })),
  when("Lurker", c => c.self.role === "lurker", leaf({ goal: "ambush" })),
  leaf({ goal: "attack" })
);
