/** I18N1: lang/en.json for tests: a Handlebars localize helper like Foundry's, and a game.i18n stand-in. */
import fs from "node:fs";
import path from "node:path";
import { flatten, format } from "../../tools/i18n/lib.mjs";

export const EN = flatten(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../../lang/en.json"), "utf8")));

/** Foundry's {{localize "KEY" name=value}}: the key itself when missing (so tests can spot it). */
export function registerLocalize(Handlebars) {
  Handlebars.registerHelper("localize", (key, options) => format(EN[key] ?? key, options?.hash ?? {}));
}

export const i18nStub = { has: k => k in EN, localize: k => EN[k] ?? k, format: (k, d) => format(EN[k] ?? k, d) };
