import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Handlebars from "handlebars";
import { convertTemplate, keyMaker, hardCodedInTemplate, hardCodedInCode, slug } from "../tools/i18n/lib.mjs";
import { outOfDate } from "../tools/i18n/sync-registries.mjs";
import { t } from "../module/i18n.mjs";
import { EN, registerLocalize, i18nStub } from "./helpers/i18n.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const read = p => fs.readFileSync(path.join(ROOT, p), "utf8");
const converted = JSON.parse(read("tools/i18n/converted.json"));

test("I18N1a: templates: text runs with values, block branches, attributes; comments untouched", () => {
  const k = keyMaker("N5E.T");
  const { out, strings } = convertTemplate(`{{!-- Note --}}<p>Hello {{user.name}}, you have {{count}} items.</p>
<span>{{#if a}}Yes please{{else}}No thanks{{/if}}</span><input placeholder="{{#if a}}Type here{{else}}Read only{{/if}}">
<button aria-label="Remove {{name}}">×</button>{{x}}`, k);
  assert.match(out, /^\{\{!-- Note --\}\}/);
  assert.match(out, /\{\{localize "N5E\.T\.HelloYouHaveItems" name=user\.name count=count\}\}/);
  assert.match(out, /\{\{#if a\}\}\{\{localize "N5E\.T\.YesPlease"\}\}\{\{else\}\}\{\{localize "N5E\.T\.NoThanks"\}\}\{\{\/if\}\}/);
  assert.match(out, /placeholder="\{\{#if a\}\}\{\{localize "N5E\.T\.TypeHere"\}\}\{\{else\}\}\{\{localize "N5E\.T\.ReadOnly"\}\}\{\{\/if\}\}"/);
  assert.match(out, /aria-label="\{\{localize "N5E\.T\.Remove" name=name\}\}"/);
  assert.equal(strings["N5E.T.HelloYouHaveItems"], "Hello {name}, you have {count} items.");
  assert.deepEqual(hardCodedInTemplate(out), [], "a converted template has nothing left");
  assert.equal(k("Hello {name}, you have {count} items."), "N5E.T.HelloYouHaveItems", "the same text keeps its key");
  assert.equal(slug("Don't show this again until the next update"), "DonTShowThisAgain");
});

test("I18N1a: hard-coded strings in code are found; keys and plain ids are not", () => {
  assert.deepEqual(hardCodedInCode(`ui.notifications.warn("Only the GM."); ui.notifications.info(t("N5E.X")); x = { label: "Open", name: "n5e.key", title: "N5E.Apps.X", icon: "fa-x" };`),
    ["Only the GM.", "Open"]);
});

test("I18N1a: converted files have no hard-coded text", () => {
  for ( const f of converted.templates ) assert.deepEqual(hardCodedInTemplate(read(f)), [], f);
  for ( const { file, ignore = [] } of converted.code ) assert.deepEqual(hardCodedInCode(read(file)).filter(s => !ignore.includes(s)), [], file);
});

test("I18N1a: every key used by converted files is in lang/en.json; registries are in sync", () => {
  const missing = [];
  for ( const f of converted.templates ) for ( const m of read(f).matchAll(/localize "([^"]+)"/g) ) if ( !(m[1] in EN) ) missing.push(`${f}: ${m[1]}`);
  for ( const { file } of converted.code ) for ( const m of read(file).matchAll(/["`](N5E\.[A-Za-z0-9_.]+)["`]/g) ) if ( !(m[1] in EN) ) missing.push(`${file}: ${m[1]}`);
  assert.deepEqual(missing, []);
  assert.deepEqual(outOfDate(), [], "run node tools/i18n/sync-registries.mjs");
  assert.equal(EN["N5E.Rules.critDamage.Label"], "Critical damage");
  assert.equal(EN["N5E.Keybindings.HotbarSlot0"], "Action HUD hotbar slot 0");
});

test("I18N1a: templates render the same English; t() reads the language file and falls back to English", () => {
  registerLocalize(Handlebars);
  if ( !Handlebars.helpers.checked ) Handlebars.registerHelper("checked", v => (v ? "checked" : "")); // Foundry's helper
  const html = Handlebars.compile(read("templates/apps/report-form.hbs"))({ bug: true, v: {}, types: [], severities: [], errorCount: 3, details: [], sent: { number: 7, url: "#" } });
  assert.match(html, /Report #7 sent\. Thank you!/);
  assert.match(html, /Include recent console errors \(3\)/);
  assert.match(html, /placeholder="e\.g\. Rasengan doesn&#x27;t spend chakra"|placeholder="e\.g\. Rasengan doesn't spend chakra"/);
  assert.doesNotMatch(html, /N5E\./, "no missing keys");
  const welcome = Handlebars.compile(read("templates/apps/welcome.hbs"))({ version: "1", pages: [], changes: [] });
  assert.match(welcome, /Open the full guide/);
  assert.doesNotMatch(welcome, /N5E\./);
  const prev = globalThis.game;
  globalThis.game = { ...(prev ?? {}), i18n: i18nStub };
  try {
    assert.equal(t("N5E.Apps.Report.Sent", { number: 3 }), "Report #3 sent. Thank you!");
    assert.equal(t("N5E.Nope", null, "English {x}"), "English {x}");
  } finally { globalThis.game = prev; }
  assert.equal(t("N5E.Nope", { x: 1 }, "English {x}"), "English 1", "no game.i18n: the fallback, filled");
});
