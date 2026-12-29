/**
 * IDENT1 (PF2E2, King 2026-12-29): unidentified items. Pure. The GM makes an item unidentified with the skill and DC
 * to identify it (the rank's scroll identify DC is suggested); players see a generic name, image and description
 * until a successful Identify check, or until the GM reveals it. The real data waits at flags.n5e.identity.
 */
export const MYSTERY_IMG = "icons/svg/mystery-man.svg";

const TYPE_NAMES = { weapon: "weapon", armor: "armour", equipment: "item", consumable: "consumable", tool: "tool", loot: "item" };

/** The update that hides an item's identity. */
export function unidentifyUpdate(item, { skill, dc } = {}) {
  const kind = TYPE_NAMES[item?.type] ?? "item";
  return {
    name: `Unidentified ${kind}`, img: MYSTERY_IMG, "system.description": "<p>You don't know what this is yet.</p>",
    "flags.n5e.identity": { name: item.name, img: item.img, description: item.system?.description ?? "", skill: String(skill ?? ""), dc: Number(dc) || 15 }
  };
}

/** The update that reveals it. */
export function identifyUpdate(item) {
  const id = item?.flags?.n5e?.identity;
  if ( !id ) return null;
  return { name: id.name, img: id.img, "system.description": id.description, "flags.n5e.-=identity": null };
}

export const isUnidentified = item => !!item?.flags?.n5e?.identity;

/** The DC to suggest for an item: its rank's scroll identify DC, else 15. */
export function suggestedDC(item, jutsuScrollTable = {}) {
  const rank = item?.system?.rank;
  return Number(jutsuScrollTable?.[rank]?.identify) || 15;
}
