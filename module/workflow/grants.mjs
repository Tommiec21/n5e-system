/**
 * EFF2 (King 2026-12-29): grantItem and choiceSet, run by the user who added the source (rules/grants.mjs).
 *   An item or effect with choiceSet elements asks its choices first (stored at flags.n5e.choices); then its
 *   grantItem elements add their items, linked by flags.n5e.grantedBy. Removing the source removes them.
 */
import { pendingChoices, missingGrants, grantedBy } from "../rules/grants.mjs";

const G = () => globalThis.game;
const actorOf = doc => (doc?.parent?.documentName === "Actor" ? doc.parent : doc?.parent?.parent?.documentName === "Actor" ? doc.parent.parent : null);

async function ask(p) {
  const { DialogV2 } = foundry.applications.api;
  const options = p.choices.map(c => `<option value="${foundry.utils.escapeHTML?.(c.value) ?? c.value}">${foundry.utils.escapeHTML?.(c.label) ?? c.label}</option>`).join("");
  return DialogV2.prompt({ window: { title: p.prompt }, content: `<label>${p.prompt}<select name="choice">${options}</select></label>`,
    ok: { label: "Choose", callback: (event, button) => button.form.elements.choice.value }, rejectClose: false });
}

/** Ask a source's choices, then add its grants. */
export async function onSourceAdded(source) {
  const actor = actorOf(source);
  if ( !actor?.isOwner ) return;
  const N5E = CONFIG.N5E ?? {};
  for ( const p of pendingChoices(source, { damageTypes: N5E.damageTypes, conditions: N5E.conditions, skills: N5E.skills }) ) {
    const value = await ask(p);
    if ( value != null ) await source.update({ [`flags.n5e.choices.${p.flag}`]: value });
  }
  const grants = missingGrants(source, actor.items);
  if ( !grants.length ) return;
  const data = [];
  for ( const g of grants ) {
    const doc = await fromUuid(g.uuid);
    if ( !doc || doc.documentName !== "Item" ) { G().ui?.notifications?.warn?.(`${source.name}: the granted item ${g.uuid} wasn't found.`); continue; }
    const obj = doc.toObject();
    delete obj._id;
    obj.flags = { ...(obj.flags ?? {}), n5e: { ...(obj.flags?.n5e ?? {}), grantedBy: { sourceUuid: source.uuid, index: g.index }, ...(g.choices ? { choices: g.choices } : {}) } };
    data.push(obj);
  }
  if ( data.length ) await actor.createEmbeddedDocuments("Item", data);
}

/** Remove what a source granted. */
export async function onSourceRemoved(source) {
  const actor = actorOf(source);
  if ( !actor?.isOwner ) return;
  const ids = grantedBy(source.uuid, actor.items).map(i => i.id).filter(id => actor.items.has(id));
  if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
}

/** Called once (init). */
export function registerGrants() {
  const mine = userId => userId === G().user?.id;
  const has = doc => (doc?.flags?.n5e?.rules ?? []).some(e => e?.key === "grantItem" || e?.key === "choiceSet");
  for ( const type of ["Item", "ActiveEffect"] ) {
    Hooks.on(`create${type}`, (doc, options, userId) => { if ( mine(userId) && has(doc) ) void onSourceAdded(doc).catch(error => console.warn("n5e | grants", error)); });
    Hooks.on(`delete${type}`, (doc, options, userId) => { if ( mine(userId) && has(doc) ) void onSourceRemoved(doc).catch(error => console.warn("n5e | grants", error)); });
  }
}
