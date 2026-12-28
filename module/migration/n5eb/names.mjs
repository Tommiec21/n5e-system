/**
 * MIG1 (N5eB → N5e 4.0 conversion, docs/migration/MIG1_PLAN.md): name rules shared by the offline
 * match tool (tools/migration/n5eb-match.mjs) and the in-Foundry importer. Pure functions.
 */

/** Lowercase, no accents (ū → u), no punctuation, single spaces. */
export function normName(name) {
  return String(name ?? "")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const RELEASES = "(?:water|fire|earth|wind|lightning|medical|yin|yang|yin yang|ice|wood|lava|boil|storm|scorch|dust|swift|magnet|explosion|crystal|steel|dark|light|sand|blaze|shadow|paper)";
const PREFIX = new RegExp(`^${RELEASES} release `);
const TRAILING = / (?:jutsu|technique|no jutsu|clan)$/;

/** Name aliases N5eB uses for content N5e 4.0 renamed (normalized → normalized). */
export const NAME_ALIASES = Object.freeze({
  "synthetic human": "jinzo",
  "non clan": "non clan"
});

/** Every normalized form a name may match under: as is, alias, no parenthetical, no "X Release" prefix, no "Jutsu" suffix. */
export function nameVariants(name) {
  const base = normName(name);
  const out = new Set([base]);
  const add = v => { const t = v.trim(); if ( t ) out.add(t); };
  if ( NAME_ALIASES[base] ) add(NAME_ALIASES[base]);
  add(normName(String(name ?? "").replace(/\([^)]*\)/g, " ")));
  // "Beast Imitating Art: Bat/Snake" also answers to "Beast Imitating Art: Bat" and "...: Snake".
  const slash = /^(.*?)([^\s:]+)\/([^\s:]+)(.*)$/.exec(String(name ?? ""));
  if ( slash ) { add(normName(slash[1] + slash[2] + slash[4])); add(normName(slash[1] + slash[3] + slash[4])); }
  for ( const v of [...out] ) {
    add(v.replace(PREFIX, ""));
    add(v.replace(TRAILING, ""));
    add(v.replace(PREFIX, "").replace(TRAILING, ""));
  }
  return [...out];
}

/** Matching keys: each variant with plurals dropped and spaces removed ("Thunder Bolts" = "thunderbolt"). */
export function matchKeys(name) {
  return [...new Set(nameVariants(name).map(compactKey))];
}

/** One normalized variant as a key: words singular (trailing s off words over 3 letters), no spaces. */
export function compactKey(variant) {
  return variant.split(" ").map(w => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)).join("");
}

/** Edit distance of two strings. */
export function editDistance(a, b) {
  const m = a.length, n = b.length;
  if ( !m || !n ) return Math.max(m, n);
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for ( let i = 1; i <= m; i++ ) {
    const cur = [i];
    for ( let j = 1; j <= n; j++ ) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/** The distinctive part of a name for close matching: no "X Release" prefix, no "Jutsu" suffix, compact. */
export function coreKey(name) {
  return compactKey(normName(String(name ?? "").replace(/\([^)]*\)/g, " ")).replace(PREFIX, "").replace(TRAILING, ""));
}

/** Which N5e 4.0 document types an N5eB type may become. */
export const TYPE_TARGETS = Object.freeze({
  spell: ["jutsu"],
  race: ["clan"],
  class: ["class"],
  subclass: ["subclass"],
  background: ["background"],
  feat: ["feat", "amp", "stance", "condition"],
  classmod: ["feat"],
  weapon: ["weapon"],
  equipment: ["armor", "loot", "consumable", "container", "weapon"],
  consumable: ["consumable", "loot"],
  tool: ["loot", "consumable", "container"],
  loot: ["loot", "consumable", "container"],
  container: ["container", "loot"],
  backpack: ["container", "loot"],
  npc: ["npc"],
  character: ["npc"]
});

export const targetTypes = type => TYPE_TARGETS[type] ?? [];

/** Similarity 0-1 of two strings (1 - edit distance / longer length). */
export function similarity(a, b) {
  if ( a === b ) return 1;
  if ( !a.length || !b.length ) return 0;
  return 1 - editDistance(a, b) / Math.max(a.length, b.length);
}

/** Words of a folder path, normalized (used to tell same-named features of different classes apart). */
export const pathWords = path => new Set(normName(path).split(" ").filter(w => w.length > 2));
