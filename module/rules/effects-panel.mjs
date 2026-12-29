/**
 * EFFP1 (COMBO1c): the effects panel for a token. Pure: what it lists, from the actor's effects.
 * Sections: Amps (with the Amp limit and how many count), Conditions (ranks, + / −), States, Other effects;
 * concentration on top. Each row: name, image, time left in rounds, source, text on hover, what × does.
 */

const ROUND_SECONDS = 6;

/** Rounds left on an effect's duration (same as the action HUD's chips), or null. */
function roundsLeft(duration) {
  const left = Number(duration?.remaining);
  if ( !Number.isFinite(left) || left <= 0 ) return null;
  if ( duration.type === "seconds" ) return Math.ceil(left / ROUND_SECONDS);
  if ( duration.type === "turns" ) return Math.ceil(left);
  return null;
}

const list = v => (v ? Array.from(v) : []);

/** One row's kind: amp | condition | state | effect. */
export function rowKind(e) {
  if ( e.type === "amp" ) return "amp";
  if ( e.type === "condition" ) return "condition";
  if ( list(e.statuses).length ) return "state";
  return "effect";
}

/**
 * @param {object} actor
 * @param {object} cfg  {conditions, states (CONFIG.N5E registries), ampLimit ("none" | "ruleOfThree" | "singleton"),
 *                       sourceName(uuid) → name, conditionText(key, ranks) → text, concentrating: [{name}]}
 */
export function effectsPanelVM(actor, cfg = {}) {
  const sections = { amp: [], condition: [], state: [], effect: [] };
  for ( const e of list(actor?.effects) ) {
    if ( e.disabled || e.isSuppressed ) continue;
    const kind = rowKind(e);
    const key = kind === "condition" ? e.system?.key : kind === "state" ? list(e.statuses)[0] : "";
    const def = kind === "condition" ? cfg.conditions?.[key] : kind === "state" ? cfg.states?.[key] : null;
    const max = def?.maxRanks ?? null;
    const ranks = kind === "condition" ? Number(e.system?.ranks) || 1 : null;
    const rounds = roundsLeft(e.duration);
    const srcUuid = e.system?.sourceUuid || e.origin || "";
    const text = kind === "condition" ? cfg.conditionText?.(key, ranks) ?? "" : (e.description || def?.text || "");
    // EFF2: a hidden effect is "Unknown effect" to players.
    if ( e.flags?.n5e?.hidden && !cfg.isGM ) {
      sections.effect.push({ id: e.id, kind: "effect", key: "", name: "Unknown effect", img: "icons/svg/mystery-man.svg", ranks: null, ranked: false, max: null, canAdd: false, rounds: "", source: "", tip: "", outside: false, hidden: true });
      continue;
    }
    sections[kind].push({
      id: e.id, kind, key, name: def?.label ?? e.name, img: e.img || def?.icon || "",
      ranks, ranked: kind === "condition" && max != null, max: max === 0 ? "∞" : max, canAdd: kind === "condition" && (max === 0 || max == null || ranks < max),
      rounds: rounds == null ? "" : `${rounds} rd`, source: srcUuid ? (cfg.sourceName?.(srcUuid) ?? "") : "", tip: text,
      outside: kind === "amp" && !!e.system?.outsideLimits
    });
  }
  const amps = sections.amp;
  const counted = amps.filter(a => !a.outside).length;
  const limit = cfg.ampLimit === "ruleOfThree" ? `Rule of 3's: ${counted} of 3` : cfg.ampLimit === "singleton" ? "Singleton: 1 per type" : "";
  const out = [
    { key: "amp", label: "Amps", note: limit, over: cfg.ampLimit === "ruleOfThree" && counted > 3, rows: amps },
    { key: "condition", label: "Conditions", rows: sections.condition },
    { key: "state", label: "States", rows: sections.state },
    { key: "effect", label: "Other effects", rows: sections.effect }
  ].filter(s => s.rows.length);
  for ( const s of out ) s.rows.sort((a, b) => a.name.localeCompare(b.name));
  return { name: actor?.name ?? "", img: actor?.img ?? "", sections: out, empty: !out.length, concentrating: list(cfg.concentrating).map(c => c.name ?? c) };
}
