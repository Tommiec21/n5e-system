import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Handlebars from "handlebars";
import { EN } from "./helpers/i18n.mjs";
import { convertCode } from "../tools/i18n/convert-code.mjs";
import { keyMaker } from "../tools/i18n/lib.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const read = p => fs.readFileSync(path.join(ROOT, p), "utf8");
const converted = JSON.parse(read("tools/i18n/converted.json"));
const CALL = /\bt\("(N5E\.[\w.]+)",\s*(?:null|\{[^{}]*\}),\s*("(?:\\.|[^"\\])*")\)/g;

test("I18N1b: code literals become t(KEY, data, English), with readable placeholders", () => {
  const { out, strings } = convertCode("ui.notifications.warn(`${actor.name} already knows ${item.name}.`); x = { label: \"Main\", title: \"n5e-id\" };", keyMaker("N5E.T"));
  assert.match(out, /t\("N5E\.T\.AlreadyKnows", \{ actorName: actor\.name, itemName: item\.name \}, "\{actorName\} already knows \{itemName\}\."\)/);
  assert.match(out, /label: t\("N5E\.T\.Main", null, "Main"\)/);
  assert.match(out, /title: "n5e-id"/, "ids stay");
  assert.equal(Object.keys(strings).length, 2);
});

test("I18N1b: every inline English fallback matches lang/en.json", () => {
  const wrong = [];
  let n = 0;
  for ( const { file } of converted.code ) {
    for ( const m of read(file).matchAll(CALL) ) {
      n++;
      if ( EN[m[1]] !== JSON.parse(m[2]) ) wrong.push(`${file}: ${m[1]}`);
    }
  }
  assert.ok(n > 100, `found ${n} calls`);
  assert.deepEqual(wrong, []);
});

test("I18N1b: sheet tabs are keys the tab strip translates; sheets render in English", () => {
  assert.match(read("module/applications/actor/character-sheet.mjs"), /\{ id: "main", label: "N5E\.Sheet\.Tabs\.main"/);
  assert.equal(EN["N5E.Sheet.Tabs.main"], "Main");
  assert.equal(EN["N5E.NpcSheet.Tabs.statblock"], "Stat Block");
  const tabs = Handlebars.compile(read("templates/actor/designs/shared/tabs.hbs"))({ tabs: { main: { id: "main", label: "N5E.Sheet.Tabs.main", icon: "x" } } });
  assert.match(tabs, />Main</);
  assert.doesNotMatch(tabs, /N5E\./);
  assert.match(read("module/applications/npc/adversary-builder.mjs"), /title: "N5E\.NpcSheet\.AdversaryBuilder"/, "window titles are keys Foundry translates");
});
