/**
 * TOKEN1 (PF2E2, King 2026-12-29): effects that change the token while active. Pure.
 *   tokenLight: {key: "tokenLight", dim: 30, bright: 15, color: "#ff8800", animation: "torch", priority?: 0}
 *   tokenImage: {key: "tokenImage", img: "path.webp", scale?: 1.2, priority?: 0}
 *   tokenName:  {key: "tokenName", name: "Shadow Clone", priority?: 0}
 * The highest priority wins (later sources on a tie). The token gets back what it had when no element is left.
 */
const list = v => (Array.isArray(v) ? v : []);

/** {light?, image?, name?} the active sources ask for. */
export function tokenOverrides(sources = []) {
  const best = {};
  for ( const s of sources ) for ( const e of list(s?.flags?.n5e?.rules) ) {
    const slot = { tokenLight: "light", tokenImage: "image", tokenName: "name" }[e?.key];
    if ( !slot ) continue;
    const p = Number(e.priority) || 0;
    if ( best[slot] && best[slot].priority > p ) continue;
    best[slot] = { ...e, priority: p };
  }
  const out = {};
  if ( best.light ) out.light = { dim: Number(best.light.dim) || 0, bright: Number(best.light.bright) || 0,
    ...(best.light.color ? { color: String(best.light.color) } : {}), ...(best.light.animation ? { animation: { type: String(best.light.animation) } } : {}) };
  if ( best.image?.img ) out.image = { src: String(best.image.img), scale: Number(best.image.scale) || null };
  if ( best.name?.name ) out.name = String(best.name.name);
  return out;
}

/** What to keep so it can be put back: the token's own light, image and name. */
export const originalOf = token => ({ light: { dim: token.light?.dim ?? 0, bright: token.light?.bright ?? 0, color: token.light?.color ?? null, animation: { type: token.light?.animation?.type ?? null } },
  texture: { src: token.texture?.src ?? "", scaleX: token.texture?.scaleX ?? 1, scaleY: token.texture?.scaleY ?? 1 }, name: token.name ?? "" });

/** The token update for these overrides (from its saved original), or null when nothing changes. */
export function tokenUpdate(token, overrides = {}) {
  const saved = token.flags?.n5e?.tokenOriginal ?? null;
  const any = !!(overrides.light || overrides.image || overrides.name);
  if ( !any && !saved ) return null;
  const base = saved ?? originalOf(token);
  const u = {};
  u.light = overrides.light ? { ...base.light, ...overrides.light } : base.light;
  u.texture = overrides.image ? { ...base.texture, src: overrides.image.src, ...(overrides.image.scale ? { scaleX: overrides.image.scale, scaleY: overrides.image.scale } : {}) } : base.texture;
  u.name = overrides.name ?? base.name;
  u["flags.n5e.tokenOriginal"] = any ? base : null;
  return u;
}
