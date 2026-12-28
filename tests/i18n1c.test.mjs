import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Handlebars from "handlebars";
import { EN } from "./helpers/i18n.mjs";
import { hardCodedInTemplate } from "../tools/i18n/lib.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const read = p => fs.readFileSync(path.join(ROOT, p), "utf8");
const converted = JSON.parse(read("tools/i18n/converted.json"));

test("I18N1c: every HUD and window template is converted (Codex's Journal Desk aside)", () => {
  const all = fs.readdirSync(path.join(ROOT, "templates/apps")).map(f => `templates/apps/${f}`)
    .concat(fs.readdirSync(path.join(ROOT, "templates/hud")).map(f => `templates/hud/${f}`));
  for ( const f of all ) {
    if ( f.endsWith("journal-desk.hbs") ) continue;
    assert.ok(converted.templates.includes(f), `${f} is listed`);
    assert.deepEqual(hardCodedInTemplate(read(f)), [], f);
  }
});

test("I18N1c: window titles are keys Foundry translates; HUD layout choices too", () => {
  const titles = [];
  for ( const { file } of converted.code ) for ( const m of read(file).matchAll(/window: \{ title: "([^"]+)"/g) ) titles.push([file, m[1]]);
  assert.ok(titles.length >= 15, `${titles.length} titles`);
  for ( const [file, key] of titles ) assert.ok(key.startsWith("N5E.") && key in EN, `${file}: ${key}`);
  assert.equal(EN["N5E.Settings.tokenHudLayout.Choices.radial"], "Hand-sign radial (around the token)");
});

test("I18N1c: the effects panel and Quick Reference render in English with no missing keys", () => {
  const panel = Handlebars.compile(read("templates/apps/effects-panel.hbs"))({ noActor: true });
  assert.match(panel, /Select a token you control\./);
  const empty = Handlebars.compile(read("templates/apps/effects-panel.hbs"))({ sections: [], empty: true, name: "Himari" });
  assert.match(empty, /Himari has no effects\./);
  for ( const html of [panel, empty] ) assert.doesNotMatch(html, /N5E\./);
});
