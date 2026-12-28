/**
 * AURA2 (SMALL1, King 2026-12-28): rings drawn on the map for each active aura and zone (rules/auras.mjs:
 * an Active Effect with flags.n5e.aura on the bearer; radius in feet from the token's centre). Pure: what
 * to draw. The Foundry side is canvas/aura-rings.mjs; a ring shows only where its token can be seen.
 */
export const RING_COLOURS = Object.freeze({ friendly: 0x3c9a4b, hostile: 0xc0392b, all: 0x3a7bd5 });
const WHO_LABEL = { friendly: "allies", hostile: "enemies", all: "everyone" };

/**
 * @param {{name: string, aura: {radius, who}}[]} auras   active aura effects on one creature
 * @param {number} distancePixels                         canvas pixels per foot (grid size / grid distance)
 * @returns {{radius: number, colour: number, label: string, who: string}[]}  largest first (drawn underneath)
 */
export function auraRings(auras, distancePixels) {
  return (auras ?? [])
    .filter(a => Number(a?.aura?.radius) > 0)
    .map(a => {
      const who = RING_COLOURS[a.aura.who] ? a.aura.who : "hostile";
      const feet = Number(a.aura.radius);
      return { radius: feet * (Number(distancePixels) || 0), colour: RING_COLOURS[who], who, label: `${a.name} · ${feet} ft · ${WHO_LABEL[who]}` };
    })
    .filter(r => r.radius > 0)
    .sort((a, b) => b.radius - a.radius);
}
