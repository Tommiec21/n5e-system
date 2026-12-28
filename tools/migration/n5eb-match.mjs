/**
 * MIG1a: build the N5eB → N5e 4.0 match table (docs/migration/MIG1_PLAN.md).
 *
 *   node tools/migration/n5eb-match.mjs <n5eb-index.json> [--out module/migration/n5eb/map.json] [--report docs/migration/N5EB_MATCH_REPORT.md]
 *
 * The index is extracted from an N5eB 3.1.x system's compendiums (one row per document: pack, id, uuid,
 * name, type, folder path, rank, discipline). It is N5eB's content and is not committed; only the map
 * (uuids and names) is. Matching, per N5eB document, among N5e documents of a compatible type:
 *   exact   same normalized name
 *   alias   same name after variants (accents, "X Release:" prefix, "Jutsu" suffix, parentheticals, renames)
 *   suggest best close name (similarity ≥ 0.82), for King to accept or reject
 * Several candidates are told apart by folder words (class / clan / subclass), rank and discipline;
 * a tie is listed as ambiguous for review.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normName, matchKeys, coreKey, editDistance, targetTypes, similarity, pathWords } from "../../module/migration/n5eb/names.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const SUGGEST_AT = 0.85;
export const MAX_EDITS = 3;
const FEATURE_PACK = /(^|-)(class|subclass|classmod|clan)$/;
const DISC = { ninjutsu: "nin", genjutsu: "gen", taijutsu: "tai", bukijutsu: "buki" };

/** Every N5e compendium document: pack, id, uuid, name, type, folder path, rank, disciplines. */
export function loadOurs(root = ROOT) {
  const system = JSON.parse(fs.readFileSync(path.join(root, "system.json"), "utf8"));
  const out = [];
  for ( const pack of system.packs ) {
    const dir = path.join(root, "packs/_source", pack.name);
    if ( !fs.existsSync(dir) ) continue;
    const files = [];
    const walk = d => { for ( const e of fs.readdirSync(d, { withFileTypes: true }) ) e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".json") && files.push(path.join(d, e.name)); };
    walk(dir);
    const docs = files.map(f => JSON.parse(fs.readFileSync(f, "utf8")));
    const folders = new Map(docs.filter(d => d._key?.startsWith("!folders!")).map(d => [d._id, d]));
    const folderPath = id => { const p = []; while ( id && folders.has(id) && p.length < 8 ) { const f = folders.get(id); p.unshift(f.name); id = f.folder; } return p.join(" / "); };
    for ( const d of docs ) {
      if ( d._key?.startsWith("!folders!") || !d.name ) continue;
      out.push({ pack: pack.name, id: d._id, uuid: `Compendium.n5e.${pack.name}.${pack.type}.${d._id}`, name: d.name, type: d.type,
        folder: folderPath(d.folder), rank: d.system?.rank ?? null, disc: d.system?.disciplines ?? (d.system?.discipline ? [d.system.discipline] : []) });
    }
  }
  return out;
}

/** Index our documents by every name variant. */
export function indexOurs(ours) {
  const byKey = new Map();
  const byWord = new Map();
  for ( const o of ours ) {
    o.norm = normName(o.name);
    o.keys = matchKeys(o.name);
    o.core = coreKey(o.name);
    o.words = pathWords(o.folder);
    o.folderNorm = normName(o.folder);
    for ( const k of o.keys ) {
      if ( !byKey.has(k) ) byKey.set(k, []);
      byKey.get(k).push(o);
    }
    for ( const w of normName(o.name).split(" ") ) if ( w.length > 2 ) { if ( !byWord.has(w) ) byWord.set(w, new Set()); byWord.get(w).add(o); }
  }
  // Class, subclass and clan names: a feature filed under one of them belongs to it.
  const owners = new Set(ours.filter(o => ["class", "subclass", "clan"].includes(o.type)).map(o => normName(o.name)).filter(n => n.length > 3));
  return { owners, byKey, byWord, byNorm: Map.groupBy ? Map.groupBy(ours, o => o.norm) : group(ours) };
}

function group(ours) {
  const m = new Map();
  for ( const o of ours ) { if ( !m.has(o.norm) ) m.set(o.norm, []); m.get(o.norm).push(o); }
  return m;
}

/** Rank candidates for one N5eB row: folder words in common, same rank, same discipline. */
function pick(row, candidates) {
  const words = pathWords(`${row.folder} ${row.pack}`);
  const disc = DISC[row.disc];
  const score = o => [...o.words].filter(w => words.has(w)).length * 2
    + (row.rank && o.rank && String(row.rank).toUpperCase() === o.rank ? 1 : 0)
    + (disc && o.disc.includes(disc) ? 1 : 0);
  const scored = [...new Set(candidates)].map(o => ({ o, s: score(o) })).sort((a, b) => b.s - a.s);
  const overlap = o => [...o.words].filter(w => words.has(w)).length;
  if ( scored.length > 1 && scored[0].s === scored[1].s ) return { ambiguous: scored.filter(x => x.s === scored[0].s).map(x => x.o) };
  return { best: scored[0].o, overlap: overlap(scored[0].o) };
}

/** Match one N5eB row against the index. */
export function matchRow(row, index) {
  const types = new Set(targetTypes(row.type));
  if ( !types.size ) return { how: "none", reason: `no 4.0 type for ${row.type}` };
  const ok = o => types.has(o.type);
  const norm = normName(row.name);
  const exact = (index.byNorm.get(norm) ?? []).filter(ok);
  if ( exact.length ) return finish(row, "exact", pick(row, exact), index);
  const alias = matchKeys(row.name).flatMap(k => index.byKey.get(k) ?? []).filter(ok);
  if ( alias.length ) return finish(row, "alias", pick(row, alias), index);
  // Close names: candidates sharing a word; compared on the distinctive part only.
  const core = coreKey(row.name);
  const pool = new Set();
  for ( const w of norm.split(" ") ) if ( w.length > 2 ) for ( const o of index.byWord.get(w) ?? [] ) if ( ok(o) ) pool.add(o);
  let best = null;
  for ( const o of pool ) {
    const d = editDistance(core, o.core);
    const s = similarity(core, o.core);
    if ( !best || s > best.score ) best = { o, score: s, d };
  }
  if ( best && best.score >= SUGGEST_AT && best.d <= MAX_EDITS ) return { how: "suggest", to: best.o, score: round(best.score) };
  return { how: "none", near: best && best.score >= 0.6 ? best.o : null, score: best ? round(best.score) : 0 };
}

const round = n => Math.round(n * 100) / 100;

/** A feature matched by name whose N5e version belongs to another named class or clan is not a match (Legacy). */
function finish(row, how, { best, ambiguous }, index) {
  if ( ambiguous ) return { how: "ambiguous", candidates: ambiguous };
  if ( row.type === "feat" && FEATURE_PACK.test(row.pack) ) {
    const owners = [...index.owners].filter(n => best.folderNorm.includes(n));
    const here = normName(`${row.folder} ${row.pack}`);
    if ( owners.length && !owners.some(n => here.includes(n)) ) return { how: "none", near: best, score: 1, reason: "same name, another class or clan" };
  }
  return { how, to: best };
}

/** Build the map and the per-pack summary. */
export function buildMap(rows, ours) {
  const index = indexOurs(ours);
  const map = {};
  const byPack = {};
  const lists = { suggest: [], ambiguous: [], none: [] };
  for ( const row of rows ) {
    if ( row.doc === "JournalEntry" || !row.type || row.type === "base" ) continue;
    const m = matchRow(row, index);
    const p = byPack[row.pack] ??= { total: 0, exact: 0, alias: 0, suggest: 0, ambiguous: 0, none: 0 };
    p.total++; p[m.how]++;
    const ref = o => ({ uuid: o.uuid, name: o.name, type: o.type, folder: o.folder });
    if ( m.how === "exact" || m.how === "alias" ) map[row.uuid] = { to: m.to.uuid, name: m.to.name, how: m.how, approved: true };
    else if ( m.how === "suggest" ) {
      map[row.uuid] = { to: m.to.uuid, name: m.to.name, how: "suggest", score: m.score, approved: false };
      lists.suggest.push({ row, to: ref(m.to), score: m.score });
    } else if ( m.how === "ambiguous" ) lists.ambiguous.push({ row, candidates: m.candidates.map(ref) });
    else lists.none.push({ row, reason: m.reason, near: m.near ? ref(m.near) : null, score: m.score });
  }
  return { map, byPack, lists };
}

const cell = v => String(v ?? "").replace(/\|/g, "\\|");

/** The review report (Markdown). */
export function reportMarkdown({ byPack, lists }, { date = new Date().toISOString().slice(0, 10) } = {}) {
  const packs = Object.entries(byPack).sort(([a], [b]) => a.localeCompare(b));
  const sum = k => packs.reduce((n, [, p]) => n + p[k], 0);
  const total = sum("total");
  const pct = n => `${Math.round(100 * n / Math.max(1, total))}%`;
  const rowName = r => `${cell(r.name)} <sub>${cell(r.type)}${r.rank ? ` · ${String(r.rank).toUpperCase()}` : ""}${r.folder ? ` · ${cell(r.folder)}` : ""}</sub>`;
  const lines = [
    `# N5eB → N5e 4.0 match report`, ``,
    `Generated ${date} by \`tools/migration/n5eb-match.mjs\` from N5eB 3.1.1's compendiums. MIG1a (docs/migration/MIG1_PLAN.md).`, ``,
    `Of ${total} N5eB compendium documents: **${sum("exact") + sum("alias")} matched** (${pct(sum("exact") + sum("alias"))}), **${sum("suggest")} suggested** for review, **${sum("ambiguous")} ambiguous**, ${sum("none")} with no N5e 4.0 version (imported as Legacy items for review).`, ``,
    `## By pack`, ``,
    `| Pack | Documents | Exact | Alias | Suggested | Ambiguous | None |`, `|---|---|---|---|---|---|---|`,
    ...packs.map(([k, p]) => `| ${k} | ${p.total} | ${p.exact} | ${p.alias} | ${p.suggest} | ${p.ambiguous} | ${p.none} |`),
    ``, `## Suggested matches (need your yes or no)`, ``,
    `Reply with the numbers to reject; every other suggestion is accepted.`, ``,
    `| # | N5eB | N5e 4.0 suggestion | Similarity |`, `|---|---|---|---|`,
    ...lists.suggest.sort((a, b) => b.score - a.score).map((s, i) => `| S${i + 1} | ${rowName(s.row)} | ${cell(s.to.name)} <sub>${cell(s.to.type)}${s.to.folder ? ` · ${cell(s.to.folder)}` : ""}</sub> | ${s.score} |`),
    ``, `## Ambiguous (same name, more than one N5e 4.0 document)`, ``,
    `Reply with the letter of the right candidate, or "none".`, ``,
    `| # | N5eB | Candidates |`, `|---|---|---|`,
    ...lists.ambiguous.map((a, i) => `| A${i + 1} | ${rowName(a.row)} | ${a.candidates.map((c, j) => `${"abcdefgh"[j]}) ${cell(c.name)} <sub>${cell(c.folder || c.type)}</sub>`).join("<br>")} |`),
    ``, `## No N5e 4.0 version`, ``
  ];
  const byP = {};
  for ( const n of lists.none ) (byP[n.row.pack] ??= []).push(n);
  for ( const [p, list] of Object.entries(byP).sort(([a], [b]) => a.localeCompare(b)) ) {
    lines.push(`<details><summary>${p} (${list.length})</summary>`, ``);
    lines.push(list.map(n => `- ${cell(n.row.name)} <sub>${cell(n.row.type)}${n.reason ? ` · ${cell(n.reason)}: ${cell(n.near?.folder ?? "")}` : n.near ? ` · nearest: ${cell(n.near.name)} (${n.score})` : ""}</sub>`).join("\n"));
    lines.push(``, `</details>`, ``);
  }
  return lines.join("\n");
}

if ( process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]) ) {
  const [indexPath, ...rest] = process.argv.slice(2);
  if ( !indexPath ) { console.error("Usage: node tools/migration/n5eb-match.mjs <n5eb-index.json> [--out file] [--report file]"); process.exit(1); }
  const opt = k => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : null; };
  const rows = JSON.parse(fs.readFileSync(indexPath, "utf8"));
  const result = buildMap(rows, loadOurs());
  const out = opt("--out") ?? path.join(ROOT, "module/migration/n5eb/map.json");
  const report = opt("--report") ?? path.join(ROOT, "docs/migration/N5EB_MATCH_REPORT.md");
  const sorted = Object.fromEntries(Object.entries(result.map).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(out, `${JSON.stringify({ source: "N5eB 3.1.1", generated: new Date().toISOString().slice(0, 10), entries: sorted }, null, 1)}\n`);
  fs.writeFileSync(report, reportMarkdown(result));
  const t = Object.values(result.byPack).reduce((a, p) => { for ( const k in p ) a[k] = (a[k] ?? 0) + p[k]; return a; }, {});
  console.log(t);
}
