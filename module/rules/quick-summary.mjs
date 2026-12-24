/**
 * QREF1 quick reference (King 2026-12-24, docs/QREF1_SPEC.md): one plain line saying what a feature,
 * jutsu or item does, for players who are overwhelmed by full rules text.
 *
 *   Written     system.quickSummary on the item (any wording the player or GM types) always wins.
 *   Automatic   built from the item's activities (authored, else read from its text): attacks,
 *               saves, damage, healing, conditions and states it inflicts, movement, summons, checks.
 *               "Attack · 5d4+10 piercing · CON save or Lacerated, Weakened".
 *   Fallback    the first sentence of the description, cut to 140 characters.
 */

const ABBR = { str: "STR", dex: "DEX", con: "CON", int: "INT", wis: "WIS", cha: "CHA" };
const MAX = 140;

/** Plain text of rich text: tags dropped, entities for spaces and quotes read, whitespace collapsed. */
export function plainText(html) {
  return String(html ?? "")
    .replace(/<\/(p|div|li|h\d)>/gi, " ").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "")
    .replace(/@\w+\[[^\]]*\]\{([^}]*)\}/g, "$1").replace(/@\w+\[([^\]]*)\]/g, "$1")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\s+/g, " ").trim();
}

/** The first sentence of rich text, at most MAX characters. */
export function firstSentence(html) {
  const text = plainText(html);
  if ( !text ) return "";
  const end = text.search(/[.!?](\s|$)/);
  const sentence = end > 0 ? text.slice(0, end + 1) : text;
  return sentence.length > MAX ? `${sentence.slice(0, MAX - 1).trimEnd()}…` : sentence;
}

const named = (key, ranks, labelOf) => {
  const label = labelOf(key) || key;
  return ranks > 1 ? `${label} ${ranks}` : label;
};

/**
 * The parts one activity adds to the line.
 * @param {object} a                       an activity (data/fields/shared.mjs activityFields)
 * @param {(key: string) => string} labelOf condition or state label by key
 */
export function activityParts(a, labelOf = k => k) {
  const parts = [];
  const type = a?.type ?? "";
  if ( type === "attack" || type === "strike" ) {
    const n = Number(a.attack?.count) || 1;
    parts.push(n > 1 ? `${n} attacks` : "Attack");
  }
  const damage = (a?.damage?.parts ?? []).filter(p => p?.formula).map(p => `${p.formula}${p.type ? ` ${p.type}` : ""}`);
  if ( damage.length ) parts.push(damage.join(" + "));
  if ( a?.heal?.formula ) {
    const pool = { cp: "CP", tempHp: "temporary HP", tempCp: "temporary CP" }[a.heal.pool] ?? "HP";
    parts.push(`Restore ${a.heal.formula} ${pool}`);
  }
  const inflicted = [...(a?.inflicts ?? []).filter(x => x?.key).map(x => x.label || named(x.key, x.ranks, labelOf)),
    ...(a?.condition?.key ? [named(a.condition.key, a.condition.ranks, labelOf)] : [])];
  const abilities = [...(a?.save?.abilities ?? [])].map(k => ABBR[k] ?? String(k).toUpperCase());
  if ( type === "save" || abilities.length ) {
    const save = `${abilities.join(" or ") || "A"} save`;
    if ( inflicted.length ) parts.push(`${save} or ${inflicted.join(", ")}`);
    else parts.push(a?.save?.onSuccess === "half" && damage.length ? `${save} for half` : save);
  } else if ( inflicted.length ) parts.push(inflicted.join(", "));
  if ( a?.movement?.kind && a.movement.distance ) parts.push(`${a.movement.kind[0].toUpperCase()}${a.movement.kind.slice(1)} ${a.movement.distance} ft`);
  if ( a?.summon?.uuid || type === "summon" ) parts.push("Summon");
  if ( a?.check?.skill ) parts.push(`${a.check.skill[0].toUpperCase()}${a.check.skill.slice(1)} check`);
  return parts;
}

/**
 * The line for an item: written summary, else from activities, else the description's first sentence.
 * @param {object} item                    an Item (or {name, system})
 * @param {object[]} activities            effectiveActivities(item)
 * @param {(key: string) => string} [labelOf]
 * @returns {{text: string, written: boolean}}
 */
export function quickSummary(item, activities = [], labelOf = k => k) {
  const written = String(item?.system?.quickSummary ?? "").trim();
  if ( written ) return { text: written, written: true };
  const seen = new Set();
  const parts = activities.flatMap(a => activityParts(a, labelOf)).filter(p => !seen.has(p) && seen.add(p));
  if ( parts.length ) return { text: parts.join(" · "), written: false };
  return { text: firstSentence(item?.system?.description), written: false };
}
