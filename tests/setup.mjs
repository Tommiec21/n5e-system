/** Preloaded by `npm test`: registers the System adapter for the rules core (SHARED1), as n5e.mjs does. */
import "../module/adapters/system.mjs";
// I18N1: Foundry's {{localize}} for every test that renders a template, from lang/en.json.
import Handlebars from "handlebars";
import { registerLocalize } from "./helpers/i18n.mjs";
registerLocalize(Handlebars);
