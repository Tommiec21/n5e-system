/** IDENT1: make an item unidentified (GM), identify it (owner, a skill check), reveal it (GM). */
import { unidentifyUpdate, identifyUpdate, isUnidentified, suggestedDC } from "../rules/identify.mjs";
import { dcTables } from "../config/core.mjs";

export async function makeUnidentified(item) {
  if ( !game.user.isGM || !item || isUnidentified(item) ) return null;
  const skills = Object.entries(CONFIG.N5E.skills ?? {}).map(([k, s]) => `<option value="${k}">${s.label ?? k}</option>`).join("");
  const { DialogV2 } = foundry.applications.api;
  const picked = await DialogV2.prompt({ window: { title: `Make ${item.name} unidentified` },
    content: `<label>Skill to identify it <select name="skill">${skills}</select></label><label>DC <input type="number" name="dc" value="${suggestedDC(item, dcTables.jutsuScroll)}"></label>`,
    ok: { label: "Make unidentified", callback: (event, button) => ({ skill: button.form.elements.skill.value, dc: Number(button.form.elements.dc.value) }) }, rejectClose: false });
  if ( !picked ) return null;
  return item.update(unidentifyUpdate(item, picked));
}

export async function revealItem(item) {
  const u = identifyUpdate(item);
  if ( u && (game.user.isGM || item.isOwner) ) return item.update(u);
  return null;
}

export async function identifyItem(item) {
  const actor = item?.parent;
  const id = item?.flags?.n5e?.identity;
  if ( !id || !actor?.isOwner ) return null;
  const [{ rollWithSpec }, { rollSpec }] = await Promise.all([import("../dice/roll.mjs"), import("../dice/d20.mjs")]);
  let outcome = null;
  await rollWithSpec(actor, { ...rollSpec(actor, "skill", id.skill || "inv"), label: "Identify item" }, { dc: id.dc, onResult: r => { outcome = r; } });
  if ( outcome?.success ) return revealItem(item);
  return null;
}

/** Context menu entries for inventory items (appended by the character sheet, beside the scroll ones). */
export function identifyContextOptions(itemOf, owner) {
  const physical = i => ["weapon", "armor", "equipment", "consumable", "tool", "loot"].includes(i?.type) && !i.flags?.n5e?.scroll;
  return [
    { name: "Identify", icon: "<i class=\"fa-solid fa-magnifying-glass\"></i>", condition: li => owner() && isUnidentified(itemOf(li)), callback: li => identifyItem(itemOf(li)) },
    { name: "Reveal (GM)", icon: "<i class=\"fa-solid fa-eye\"></i>", condition: li => game.user.isGM && isUnidentified(itemOf(li)), callback: li => revealItem(itemOf(li)) },
    { name: "Make unidentified (GM)", icon: "<i class=\"fa-solid fa-question\"></i>", condition: li => game.user.isGM && physical(itemOf(li)) && !isUnidentified(itemOf(li)), callback: li => makeUnidentified(itemOf(li)) }
  ];
}
