/**
 * Build the content package the N5e Character Builder phone app downloads (MOB3b).
 *
 *   node tools/build-mobile-content.mjs [--src <system folder>] [--out <folder>]
 *
 * Reads packs/_source and system.json from --src (default: this repository) and writes to --out
 * (default: dist/mobile-content):
 *   manifest.json          { format, system, version, packs: [{ name, count, types, bytes, hash, file }] }
 *   <pack>.<hash>.json     every item of one compendium, sorted by name; the name changes with the content
 *
 * The app compares hashes and downloads only the packs that changed. Fails when an item links to a
 * compendium item that doesn't exist. .github/workflows/mobile-content.yml publishes the result to the
 * mobile-content branch after each release. Raise FORMAT only when older apps can't read the package.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const FORMAT = 1;

/** @returns {{manifest: object, files: Map<string, string>}} */
export function buildMobileContent(src) {
  const base = path.join(src, "packs", "_source");
  const { version } = JSON.parse(fs.readFileSync(path.join(src, "system.json"), "utf8"));
  const files = new Map();
  const packs = [];
  const ids = new Set();
  const links = new Map();
  for ( const name of fs.readdirSync(base).sort() ) {
    const docs = [];
    for ( const f of fs.readdirSync(path.join(base, name), { recursive: true }) ) {
      if ( !f.endsWith(".json") ) continue;
      const doc = JSON.parse(fs.readFileSync(path.join(base, name, f), "utf8"));
      if ( String(doc._key).startsWith("!folders!") ) continue;
      for ( const key of ["_key", "folder", "sort", "ownership"] ) delete doc[key];
      docs.push(doc);
      ids.add(`${name}.${doc._id}`);
      for ( const m of JSON.stringify(doc).matchAll(/Compendium\.n5e\.([\w-]+)\.(?:Item|Actor)\.(\w{16})/g) ) links.set(`${m[1]}.${m[2]}`, doc.name);
    }
    docs.sort((a, b) => a.name.localeCompare(b.name, "en") || (a._id < b._id ? -1 : 1));
    const text = JSON.stringify(docs);
    const hash = crypto.createHash("sha256").update(text).digest("hex");
    const file = `${name}.${hash.slice(0, 12)}.json`;
    const types = {};
    for ( const d of docs ) types[d.type] = (types[d.type] ?? 0) + 1;
    files.set(file, text);
    packs.push({ name, count: docs.length, types, bytes: Buffer.byteLength(text), hash, file });
  }
  const missing = [...links].filter(([id]) => !ids.has(id));
  if ( missing.length ) throw new Error(`Content links to missing items: ${missing.slice(0, 5).map(([id, from]) => `${id} (from ${from})`).join(", ")}`);
  return { manifest: { format: FORMAT, system: "n5e", version, packs }, files };
}

if ( process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename ) {
  const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
  const root = path.resolve(import.meta.dirname, "..");
  const out = path.resolve(arg("--out", path.join(root, "dist", "mobile-content")));
  const { manifest, files } = buildMobileContent(path.resolve(arg("--src", root)));
  fs.mkdirSync(out, { recursive: true });
  for ( const [file, text] of files ) fs.writeFileSync(path.join(out, file), text);
  fs.writeFileSync(path.join(out, "manifest.json"), `${JSON.stringify(manifest, null, 1)}\n`);
  console.log(`Mobile content ${manifest.version}: ${manifest.packs.reduce((n, p) => n + p.count, 0)} items in ${manifest.packs.length} packs.`);
}
