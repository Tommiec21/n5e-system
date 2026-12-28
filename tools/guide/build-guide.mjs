/**
 * WELCOME1: builds the "N5e 4.0: What's Included" journal (packs/_source/guide) from docs/guide/*.md.
 * Usage: node tools/guide/build-guide.mjs          (write)
 *        node tools/guide/build-guide.mjs --check  (fail if the pack source is out of date)
 */
import fs from "node:fs";
import path from "node:path";
import { guidePage } from "../../module/guide/markdown.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SRC = path.join(ROOT, "docs/guide");
const OUT = path.join(ROOT, "packs/_source/guide/whats-included.json");
export const GUIDE_ENTRY_ID = "n5eGuideWhatsInc";

export function buildGuide() {
  const files = fs.readdirSync(SRC).filter(f => f.endsWith(".md")).sort();
  const pages = files.map((f, i) => {
    const { title, html } = guidePage(fs.readFileSync(path.join(SRC, f), "utf8"));
    const _id = `n5eGuidePage${String(i + 1).padStart(4, "0")}`;
    return { _id, name: title || f, type: "text", title: { show: true, level: 1 }, text: { format: 1, content: html },
      sort: (i + 1) * 100000, ownership: { default: -1 }, flags: { n5e: { guideFile: f } },
      _key: `!journal.pages!${GUIDE_ENTRY_ID}.${_id}` };
  });
  return { _id: GUIDE_ENTRY_ID, name: "N5e 4.0: What's Included", pages, folder: null, sort: 0,
    ownership: { default: 2 }, flags: { n5e: { guide: true } }, _key: `!journal!${GUIDE_ENTRY_ID}` };
}

if ( import.meta.url === `file://${process.argv[1]}` ) {
  const text = `${JSON.stringify(buildGuide(), null, 2)}\n`;
  if ( process.argv.includes("--check") ) {
    const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8") : "";
    if ( now !== text ) { console.error("✗ guide pack out of date: run node tools/guide/build-guide.mjs"); process.exit(1); }
    console.log("✓ guide pack matches docs/guide");
  } else {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, text);
    console.log(`guide: ${JSON.parse(text).pages.length} pages`);
  }
}
