/**
 * Adversary AI (docs/ADVERSARY_AI.md): the combat profile a GM sets on an adversary. Pure.
 * Defaults are provisional until King confirms them.
 */
export const AI_CHOICES = Object.freeze({
  temperament: { aggressive: "Aggressive", cautious: "Cautious", defensive: "Defensive", opportunist: "Opportunist" },
  targeting: { nearest: "Nearest", weakest: "Most hurt", dangerous: "Most dangerous", casters: "Casters first" },
  retreat: { never: "Never", quarter: "At a quarter HP", half: "At half HP" },
  chakra: { conserve: "Conserve", balanced: "Balanced", spend: "Spend freely" },
  knowledge: { observed: "Only what it can see", full: "Everything" },
  downed: { ignore: "Ignore downed foes", attack: "May attack downed foes" },
  difficulty: { low: "Low", normal: "Normal", high: "High" },
  movement: { ask: "Move when I click", auto: "Move by itself on its turn", never: "Never move it" }
});

export const AI_LABELS = Object.freeze({ temperament: "Temperament", targeting: "Goes after", retreat: "Retreats",
  chakra: "Chakra use", knowledge: "What it knows", downed: "Downed foes", difficulty: "Difficulty", movement: "Movement" });

/** Shown under each choice in the profile window. */
export const AI_HINTS = Object.freeze({
  temperament: "Aggressive: favours damage and closes in. Cautious: favours ranged attacks and keeps its distance. Defensive: stays by allies and hits whoever is on them. Opportunist: goes for hurt or hampered foes and avoids being surrounded.",
  difficulty: "Low: picks among its three best at random. High: focuses hurt foes and piles onto an ally's target.",
  movement: "Moving by itself also needs Suggest on its turn."
});

export const DEFAULT_PROFILE = Object.freeze({ auto: false, temperament: "aggressive", targeting: "nearest", retreat: "never",
  chakra: "balanced", knowledge: "observed", downed: "ignore", difficulty: "normal", movement: "ask" });

/** A complete profile from stored data; anything unknown falls back to the default. */
export function normalizeProfile(raw = {}) {
  const out = { ...DEFAULT_PROFILE, auto: !!raw?.auto };
  for ( const [key, choices] of Object.entries(AI_CHOICES) ) if ( Object.hasOwn(choices, raw?.[key] ?? "") ) out[key] = raw[key];
  return out;
}
