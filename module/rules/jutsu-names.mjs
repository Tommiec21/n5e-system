/**
 * Jutsu names on creatures drop the "X Release: " prefix (King, 2026-12-29). Only the shown name changes:
 * the stored name stays whole, so anything that matches jutsu by name must use fullName().
 */
export function shortJutsuName(name) {
  return String(name ?? "").replace(/^\p{Lu}\p{L}* Release:\s*(?=\S)/u, "");
}

/** The stored name of an item (or a plain item-like object). */
export function fullName(item) {
  return item?._source?.name ?? item?.name ?? "";
}
