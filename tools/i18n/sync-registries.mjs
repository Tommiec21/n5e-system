/**
 * I18N1: the registries' English (module/config) written into lang/en.json, so translators get every label.
 * The registry keeps the English as the fallback t() uses when a key is missing.
 * Usage: node tools/i18n/sync-registries.mjs           (write)
 *        node tools/i18n/sync-registries.mjs --check   (fail when lang/en.json is out of date)
 * I18N1a: the N5e Rules registry (N5E.Rules, N5E.RuleGroups). Later releases add the other registries.
 */
import fs from "node:fs";
import path from "node:path";
import { rules, ruleGroups } from "../../module/config/rules.mjs";
import { REPORT_TYPES, REPORT_SEVERITIES } from "../../module/rules/report.mjs";
import { setDeep, flatten } from "./lib.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const LANG = path.join(ROOT, "lang/en.json");

/** Flat key → English for every registry. */
export function registryStrings() {
  const out = {};
  for ( const [k, label] of Object.entries(ruleGroups) ) out[`N5E.RuleGroups.${k}`] = label;
  for ( const [k, r] of Object.entries(rules) ) {
    out[`N5E.Rules.${k}.Label`] = r.label;
    if ( r.hint ) out[`N5E.Rules.${k}.Hint`] = r.hint;
    if ( r.placeholder ) out[`N5E.Rules.${k}.Placeholder`] = r.placeholder;
    for ( const [c, l] of Object.entries(r.choices ?? {}) ) out[`N5E.Rules.${k}.Choices.${c}`] = l;
  }
  for ( const [k, l] of Object.entries(REPORT_TYPES) ) out[`N5E.Report.Types.${k}`] = l;
  for ( const [k, l] of Object.entries(REPORT_SEVERITIES) ) out[`N5E.Report.Severities.${k}`] = l;
  return out;
}

/** Keys missing from or different in lang/en.json. */
export function outOfDate(lang = JSON.parse(fs.readFileSync(LANG, "utf8"))) {
  const flat = flatten(lang);
  return Object.entries(registryStrings()).filter(([k, v]) => flat[k] !== v).map(([k]) => k);
}

if ( import.meta.url === `file://${process.argv[1]}` ) {
  const lang = JSON.parse(fs.readFileSync(LANG, "utf8"));
  const stale = outOfDate(lang);
  if ( process.argv.includes("--check") ) {
    if ( stale.length ) { console.error(`✗ lang/en.json is missing ${stale.length} registry strings: run node tools/i18n/sync-registries.mjs`); process.exit(1); }
    console.log("✓ lang/en.json has every registry string");
  } else {
    const strings = registryStrings();
    for ( const k of stale ) setDeep(lang, k, strings[k]);
    fs.writeFileSync(LANG, `${JSON.stringify(lang, null, 2)}\n`);
    console.log(`lang/en.json: ${stale.length} registry strings written`);
  }
}
