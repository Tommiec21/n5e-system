/**
 * I18N1: convert templates' text to {{localize}} and add the strings to lang/en.json.
 * Usage: node tools/i18n/convert-template.mjs <area> <template> [<template> ...]
 *   area: the key prefix, e.g. N5E.Apps.Welcome
 */
import fs from "node:fs";
import path from "node:path";
import { convertTemplate, keyMaker, flatten, setDeep } from "./lib.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const LANG = path.join(ROOT, "lang/en.json");
const [area, ...files] = process.argv.slice(2);
if ( !area?.startsWith("N5E.") || !files.length ) { console.error("usage: convert-template.mjs N5E.<Area> <template>..."); process.exit(1); }
const lang = JSON.parse(fs.readFileSync(LANG, "utf8"));
const keyFor = keyMaker(area, flatten(lang));
let total = 0;
for ( const f of files ) {
  const { out, strings } = convertTemplate(fs.readFileSync(f, "utf8"), keyFor);
  for ( const [k, v] of Object.entries(strings) ) setDeep(lang, k, v);
  fs.writeFileSync(f, out);
  total += Object.keys(strings).length;
  console.log(`${f}: ${Object.keys(strings).length} strings`);
}
fs.writeFileSync(LANG, `${JSON.stringify(lang, null, 2)}\n`);
console.log(`lang/en.json: +${total}`);
