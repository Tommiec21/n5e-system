/**
 * DMG2 (PF2E2, King 2026-12-29): damage changed as it's dealt, and exceptions on resistance, immunity and
 * vulnerability. Pure.
 *
 *   damageAlteration element: {key: "damageAlteration", selector: "damage", from?: "fire", to?: "lightning",
 *     dieSize?: 8, keyword?: "fireRelease"}. Changes the parts of your damage rolls that match `from` (all parts when
 *     no `from`): the type becomes `to`, every die becomes a d{dieSize}, and `keyword` joins the damage's keywords.
 *   iwrException element (on the creature taking damage): {key: "iwrException", kind: "resist"|"immune"|"vuln",
 *     type: "slashing"|"all", except: ["bukijutsu"]}: that resistance, immunity or vulnerability doesn't apply to damage
 *     whose source has one of the listed keywords.
 */
const list = v => (Array.isArray(v) ? v : v instanceof Set ? [...v] : v ? [v] : []);

/** The parts after every alteration, and a line per change. @returns {{parts, notes: string[], keywords: string[]}} */
export function alterDamage(parts = [], alterations = []) {
  const notes = [], keywords = [];
  const out = parts.map(p => ({ ...p }));
  for ( const a of alterations ) {
    let changed = false;
    for ( const p of out ) {
      if ( a.from && p.type !== a.from ) continue;
      if ( a.to && p.type !== a.to ) { p.type = a.to; changed = true; }
      if ( a.dieSize > 0 && /\d*d\d+/.test(String(p.formula)) ) {
        const next = String(p.formula).replace(/(\d*)d(\d+)/g, (m, n) => `${n}d${a.dieSize}`);
        if ( next !== p.formula ) { p.formula = next; changed = true; }
      }
    }
    if ( a.keyword ) { keywords.push(a.keyword); changed = true; }
    if ( changed ) notes.push(`${a.label}: ${[a.from && a.to ? `${a.from} → ${a.to}` : a.to ? `all → ${a.to}` : "", a.dieSize ? `d${a.dieSize} dice` : "", a.keyword ? `+${a.keyword}` : ""].filter(Boolean).join(", ")}`);
  }
  return { parts: out, notes, keywords };
}

/** Does an exception switch off this kind of trait for this type, for damage with these keywords? */
export function excepted(exceptions = [], kind, type, keywords = []) {
  const kw = list(keywords);
  return list(exceptions).find(x => x?.kind === kind && (x.type === type || x.type === "all") && list(x.except).some(k => kw.includes(k))) ?? null;
}

/** The iwrException elements on a creature's sources: [{kind, type, except, label}]. */
export function exceptionsFrom(sources = []) {
  const out = [];
  for ( const s of sources ) for ( const e of list(s?.flags?.n5e?.rules) ) {
    if ( e?.key !== "iwrException" || !["resist", "immune", "vuln"].includes(e.kind) || !e.type ) continue;
    out.push({ kind: e.kind, type: e.type, except: list(e.except), label: e.label || s.name });
  }
  return out;
}

/** A reroll of a damage card: new amounts in the same order. parts: [{type, alsoAs}], totals: the new rolls' totals. */
export function rerolledInstances(parts = [], totals = []) {
  const out = [];
  parts.forEach((p, i) => {
    const amount = Math.max(0, Number(totals[i]) || 0);
    out.push({ amount, type: p.type });
    if ( p.alsoAs ) out.push({ amount, type: p.alsoAs });
  });
  return out;
}
