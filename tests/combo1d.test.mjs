import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { KEYBINDINGS, SLOT_KEYS, slotIndex, stepKey, activates } from "../module/rules/a11y.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const read = p => fs.readFileSync(path.join(ROOT, p), "utf8");

test("COMBO1d A11Y1: hotbar slot keys 1–9 then 0", () => {
  assert.equal(SLOT_KEYS.length, 10);
  assert.equal(slotIndex("Digit1"), 0);
  assert.equal(slotIndex("Digit0"), 9);
  assert.equal(slotIndex("KeyA"), -1);
});

test("COMBO1d A11Y1: tab stepping wraps both ways", () => {
  const keys = ["all", "strikes", "nin"];
  assert.equal(stepKey(keys, "all", 1), "strikes");
  assert.equal(stepKey(keys, "nin", 1), "all");
  assert.equal(stepKey(keys, "all", -1), "nin");
  assert.equal(stepKey([], "all", 1), null);
  assert.ok(activates({ key: "Enter" }) && activates({ key: " " }) && !activates({ key: "a" }));
});

test("COMBO1d A11Y1: the keybindings the spec lists", () => {
  assert.deepEqual(KEYBINDINGS.map(k => k[0]), ["toggleHud", "quickReference", "effectsPanel", "endTurn", "nextTab", "previousTab"]);
  const src = read("module/applications/keybindings.mjs");
  assert.match(src, /hotbarSlot/);
  assert.match(src, /return false/, "slot keys fall through to Foundry's macro bar when the HUD hotbar isn't showing");
  assert.match(read("n5e.mjs"), /registerKeybindings\(\)/);
});

test("COMBO1d A11Y1: every icon-only button and link has a label", () => {
  const files = [];
  const walk = d => { for ( const f of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }) ) {
    const p = `${d}/${f.name}`;
    if ( f.isDirectory() ) walk(p); else if ( p.endsWith(".hbs") && !p.includes("journal-desk") ) files.push(p);
  } };
  walk("templates");
  const missing = [];
  for ( const f of files ) {
    const s = read(f);
    for ( const m of s.matchAll(/<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/g) ) {
      const [, , attrs, inner] = m;
      const text = inner.replace(/<[^>]+>|\{\{[^}]*\}\}/g, "").trim();
      if ( text || /\{\{(?!#|\/|else)[^}]*\}\}/.test(inner) || /aria-label|title=/.test(attrs) ) continue;
      missing.push(`${f}: ${attrs.trim().slice(0, 60)}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("COMBO1d A11Y1: HUD pills are focusable, and unavailable ones are marked without colour", () => {
  const hbs = read("templates/hud/token-hud.hbs");
  const pills = [...hbs.matchAll(/<a class="pill-main"[^>]*>/g)].map(m => m[0]);
  assert.equal(pills.length, 2);
  for ( const p of pills ) {
    assert.match(p, /tabindex="0"/);
    assert.match(p, /role="button"/);
    assert.match(p, /N5E\.Hud\.NotAvailableNow/); // I18N1: "(not available now)" in lang/en.json
  }
  assert.match(read("styles/token-hud.css"), /\.dim \.nm::after/);
  assert.match(read("module/applications/token-hud.mjs"), /ev\.key === "Escape"/);
});
