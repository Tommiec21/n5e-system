/**
 * RULE2 itemAlteration (COMBO1b): an element that changes other items' data while its source is active.
 *   {key: "itemAlteration", itemType?, keyword?, itemName?, property, mode: add|override, value}
 * property: cost (a jutsu's chakra cost) · range (feet) · areaSize (feet) · damageDice (dice in each damage part:
 * "add 1" turns 2d6 into 3d6) · uses (maximum uses) · activation (override: "bonus", "reaction"...).
 * Only prepared data changes (applied during the actor's prepare, step 10); nothing is written to an item.
 * Each altered item lists what changed it in item.n5eAlterations. Prepares run again without the system data
 * being rebuilt, so every change is recorded and undone before the next apply (item.n5eAltered), unless the
 * item's system data was rebuilt since (an update): then the records are dropped.
 */
import { ruleSources, rollOptions, testPredicate } from "./elements.mjs";

const list = v => (v ? Array.from(v) : []);
const elementsOf = s => (Array.isArray(s.flags?.n5e?.rules) ? s.flags.n5e.rules : []).filter(e => e?.key === "itemAlteration");

/** Does this alteration pick this item? */
export function picks(e, item) {
  if ( e.itemType && item.type !== e.itemType ) return false;
  if ( e.keyword && !list(item.system?.keywords).includes(e.keyword) ) return false;
  if ( e.itemName && String(item.name).trim().toLowerCase() !== String(e.itemName).trim().toLowerCase() ) return false;
  return true;
}

const num = (current, e) => (e.mode === "override" ? Number(e.value) : (Number(current) || 0) + Number(e.value));

/** "2d6 + 3" with +1 die per term → "3d6 + 3". */
export function addDice(formula, n) {
  return String(formula ?? "").replace(/(\d*)d(\d+)/g, (_, count, faces) => `${Math.max(1, (Number(count) || 1) + n)}d${faces}`);
}
const setDice = (formula, n) => String(formula ?? "").replace(/(\d*)d(\d+)/g, (_, count, faces) => `${Math.max(1, n)}d${faces}`);

/** Apply one alteration to one item's (prepared) system data. Returns true when something changed. */
export function alterItem(item, e, set = (obj, key, value) => { obj[key] = value; }) {
  const sys = item.system;
  if ( !sys ) return false;
  switch ( e.property ) {
    case "cost":
      if ( !sys.cost || !["chakra"].includes(sys.cost.mode ?? "chakra") ) return false;
      set(sys.cost, "value", Math.max(0, num(sys.cost.value, e)));
      return true;
    case "range":
      if ( !sys.target?.range ) return false;
      set(sys.target.range, "value", Math.max(0, num(sys.target.range.value, e)));
      return true;
    case "areaSize":
      if ( !sys.target?.area || sys.target.area.size == null ) return false;
      set(sys.target.area, "size", Math.max(0, num(sys.target.area.size, e)));
      return true;
    case "uses":
      if ( !sys.uses ) return false;
      set(sys.uses, "max", e.mode === "override" ? String(Number(e.value)) : `${sys.uses.max || 0} + ${Number(e.value)}`);
      return true;
    case "activation":
      if ( !sys.activation ) return false;
      set(sys.activation, "type", String(e.value));
      return true;
    case "damageDice": {
      let changed = false;
      for ( const a of list(sys.activities) ) for ( const p of list(a?.damage?.parts) ) {
        if ( !p?.formula || !/d\d/.test(p.formula) ) continue;
        set(p, "formula", e.mode === "override" ? setDice(p.formula, Number(e.value)) : addDice(p.formula, Number(e.value)));
        changed = true;
      }
      return changed;
    }
    default: return false;
  }
}

/** The actor's active itemAlteration elements: [{element, label, sourceId}]. */
export function alterationsFor(actor) {
  const options = rollOptions(actor, {}, null);
  const out = [];
  for ( const source of ruleSources(actor) ) {
    if ( source.flags?.n5e?.ruleToggle?.enabled === false ) continue;
    for ( const e of elementsOf(source) ) if ( !e.on && testPredicate(e.predicate, options) ) out.push({ element: e, label: e.label || source.name, sourceId: source.id ?? source._id });
  }
  return out;
}

/** Undo the changes the last apply made (unless the item's system data was rebuilt since). */
export function restoreItem(item) {
  const rec = item.n5eAltered;
  if ( rec && rec.system === item.system ) for ( const [obj, key, old] of [...rec.changes].reverse() ) obj[key] = old;
  item.n5eAltered = null;
  item.n5eAlterations = [];
}

/** Apply every alteration to every item it picks (prepare step 10, before item numbers are worked out). */
export function applyAlterations(items, alterations) {
  for ( const item of items ) {
    if ( item.n5eAltered || item.n5eAlterations?.length ) restoreItem(item);
    if ( !alterations.length ) continue;
    const changes = [];
    const set = (obj, key, value) => { changes.push([obj, key, obj[key]]); obj[key] = value; };
    for ( const { element: e, label, sourceId } of alterations ) {
      if ( item.id && item.id === sourceId ) continue;
      if ( !picks(e, item) || !alterItem(item, e, set) ) continue;
      (item.n5eAlterations ??= []).push({ label, property: e.property, mode: e.mode, value: e.value });
    }
    if ( changes.length ) item.n5eAltered = { system: item.system, changes };
  }
}
