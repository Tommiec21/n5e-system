/**
 * REACT1b (COMBO1a; docs/REACT1_SPEC.md R2, King Q-R2): the Yes list. Pure: which pills it shows and in what
 * order (every feature and jutsu, by section, then rank, then name), and what using one spends.
 */
const RANK_ORDER = ["E", "D", "C", "B", "A", "S"];
/** HUD groups the list leaves out: basic actions and skills aren't reactions. */
const SKIP = new Set(["core", "skills"]);

const rankIndex = r => { const i = RANK_ORDER.indexOf(String(r ?? "").toUpperCase()); return i < 0 ? -1 : i; };

/** The list's sections from the HUD's groups (view-models/token-hud.mjs hudGroups): [{key, label, pills}]. */
export function reactionSections(groups = []) {
  return groups.filter(g => !SKIP.has(g.key) && (g.pills ?? []).length).map(g => ({
    key: g.key, label: g.label,
    pills: [...g.pills].sort((a, b) => rankIndex(a.rank) - rankIndex(b.rank) || String(a.name).localeCompare(String(b.name)))
  }));
}

/** The action-economy slot a use spends ("reaction" | "bonus" | "action"), or null for No action / free. */
export function economyToSpend(pill) {
  return ["reaction", "bonus", "action"].includes(pill?.economy) ? pill.economy : null;
}

/** "Reaction available" / "Reaction used" for the list's header. */
export function reactionStatus(economyFlags = {}) {
  return economyFlags?.reaction ? "Reaction used this round" : "Reaction available";
}
