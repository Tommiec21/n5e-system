/**
 * I18N1 (King 2026-12-28): interface text from lang/en.json (or the user's language).
 *   t("N5E.Apps.Welcome.Title")                     → the string
 *   t("N5E.Apps.Report.Sent", {number: 12})         → "Report #12 sent. Thank you!"
 *   t("N5E.Rules.critDamage.Label", {}, "Critical damage")   → falls back to English when the key is missing
 * Templates use Foundry's {{localize "KEY" name=value}}.
 */
const fill = (text, data) => String(text).replace(/\{(\w+)\}/g, (all, k) => (data && k in data ? String(data[k]) : all));

export function t(key, data = null, fallback = null) {
  const i18n = globalThis.game?.i18n;
  if ( i18n?.has?.(key) ) return data ? i18n.format(key, data) : i18n.localize(key);
  return fill(fallback ?? key, data);
}
