import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { guidePage } from "../module/guide/markdown.mjs";
import { changesSince, compareVersions, splashDue } from "../module/guide/whats-new.mjs";
import { buildGuide } from "../tools/guide/build-guide.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const read = p => fs.readFileSync(path.join(ROOT, p), "utf8");

test("WELCOME1: guide Markdown to HTML (title, headings, nested bullets, bold, escaping)", () => {
  const { title, html, intro } = guidePage("# Page\n\nIntro **line** <b>.\n\n## Part\n- one\n  - sub\n- two\n");
  assert.equal(title, "Page");
  assert.equal(intro, "Intro line <b>.");
  assert.equal(html, "<p>Intro <strong>line</strong> &lt;b&gt;.</p><h2>Part</h2><ul><li>one<ul><li>sub</li></ul></li><li>two</li></ul>");
});

test("WELCOME1: the compendium source matches docs/guide, one page per file", () => {
  const built = buildGuide();
  const files = fs.readdirSync(path.join(ROOT, "docs/guide")).filter(f => f.endsWith(".md"));
  assert.equal(built.pages.length, files.length);
  assert.equal(built.pages[0].name, "Welcome to N5e 4.0");
  assert.equal(read("packs/_source/guide/whats-included.json"), `${JSON.stringify(built, null, 2)}\n`,
    "run node tools/guide/build-guide.mjs");
  for ( const p of built.pages ) assert.match(p._key, /^!journal\.pages!n5eGuideWhatsInc\./);
  const sys = JSON.parse(read("system.json"));
  assert.ok(sys.packs.some(p => p.name === "guide" && p.type === "JournalEntry"));
  assert.ok(sys.packFolders[0].packs.includes("guide"));
});

test("WELCOME1: what's new since the last version seen; the splash's per-update hiding", () => {
  const md = "## 0.3.0-alpha.1 — Third\n\n- c\n\n## 0.2.0-alpha.1 — Second\n\n- b\n\n## 0.1.0-alpha.1 — First\n- a\n";
  assert.deepEqual(changesSince(md, "0.1.0-alpha.1").map(c => c.version), ["0.3.0-alpha.1", "0.2.0-alpha.1"]);
  assert.equal(changesSince(md, "").length, 3);
  assert.equal(changesSince(md, "", 1)[0].title, "Third");
  assert.equal(compareVersions("0.10.0", "0.9.9"), 1);
  assert.equal(compareVersions("0.1.0-alpha.2", "0.1.0-alpha.1"), 1);
  assert.equal(splashDue("0.127.0", ""), true);
  assert.equal(splashDue("0.127.0", "0.127.0"), false);
  assert.equal(splashDue("0.128.0", "0.127.0"), true, "shows again after the next update");
});

test("WELCOME1: splash, guide button and registration are wired", () => {
  const src = read("module/applications/welcome.mjs");
  assert.match(src, /syncWorldGuide/);
  assert.match(src, /N5e Guide/);
  assert.match(read("templates/apps/welcome.hbs"), /name="hideUntilNext"/);
  assert.match(read("n5e.mjs"), /registerWelcome\(\)/);
});
