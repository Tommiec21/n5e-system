/**
 * I18N1 (King 2026-12-28): moving interface text into lang/en.json. Pure helpers shared by the converters,
 * the registry sync and the hard-coded text check.
 *
 * Templates: a "text run" is text plus simple {{value}} mustaches between tags and block helpers. Each run with
 * words becomes {{localize "KEY" name=value}} and en.json gets "Text {name}". Plain-text values of aria-label,
 * data-tooltip, placeholder, title and alt attributes are converted the same way. Runs inside {{!-- --}} comments
 * and attributes holding block helpers are left alone.
 */

const TOKEN = /(\{\{!--[\s\S]*?--\}\}|\{\{![\s\S]*?\}\}|\{\{\{[\s\S]*?\}\}\}|\{\{[\s\S]*?\}\}|<[^>]*>)/g;
const SIMPLE = /^\{\{\s*(?!else\s*\}\})([@a-zA-Z_][\w.@]*)\s*\}\}$/;
const ATTRS = ["aria-label", "data-tooltip", "placeholder", "title", "alt"];
const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'", "&nbsp;": " ", "&hellip;": "…", "&mdash;": "—", "&ndash;": "–", "&times;": "×" };

const decode = s => s.replace(/&[a-z#0-9]+;/gi, e => ENTITIES[e] ?? e);
export const hasWords = s => /[A-Za-z]{2}/.test(decode(String(s).replace(/\{[^}]*\}/g, "")));

/** "Open the full guide" → "OpenTheFullGuide" (first five words, letters and digits). */
export function slug(text) {
  const words = decode(text).replace(/\{[^}]*\}/g, " ").match(/[A-Za-z0-9]+/g) ?? ["Text"];
  return words.slice(0, 5).map(w => w[0].toUpperCase() + w.slice(1)).join("") || "Text";
}

/** A run of tokens (text and simple mustaches) as a format string with named placeholders. */
function runToFormat(tokens) {
  const params = [];
  let text = "";
  for ( const t of tokens ) {
    const m = t.match(SIMPLE);
    if ( m ) {
      const path = m[1];
      let name = path.split(".").pop().replace(/^@/, "") || "value";
      if ( ["this", "else", "true", "false", "null", "undefined"].includes(name) ) name = "value";
      while ( params.some(p => p.name === name && p.path !== path) ) name += "2";
      if ( !params.some(p => p.path === path) ) params.push({ name, path });
      text += `{${params.find(p => p.path === path).name}}`;
    } else text += t;
  }
  return { text, params };
}

/**
 * Convert a template. keyFor(text) gives (and remembers) the key for a string.
 * @returns {{out: string, strings: Record<string, string>}}
 */
export function convertTemplate(src, keyFor) {
  const strings = {};
  const parts = String(src).split(TOKEN).filter(p => p !== "");
  const out = [];
  let run = [];
  const flush = () => {
    if ( !run.length ) return;
    const raw = run.join("");
    const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
    const trimmed = run.slice();
    // Trim whitespace off the first and last text tokens.
    const body = raw.trim();
    if ( !hasWords(body) || !trimmed.some(t => !SIMPLE.test(t) && hasWords(t)) ) { out.push(raw); run = []; return; }
    const tokens = body.split(TOKEN).filter(p => p !== "");
    const { text, params } = runToFormat(tokens);
    const value = decode(text).replace(/\s+/g, " ");
    const key = keyFor(value);
    strings[key] = value;
    out.push(`${lead}{{localize "${key}"${params.map(p => ` ${p.name}=${p.path}`).join("")}}}${trail}`);
    run = [];
  };
  for ( const p of parts ) {
    const isTag = p.startsWith("<");
    const isMustache = p.startsWith("{{");
    if ( !isTag && !isMustache ) { run.push(p); continue; }
    if ( isMustache && SIMPLE.test(p) ) { run.push(p); continue; }
    flush();
    out.push(isTag ? convertTag(p, keyFor, strings) : p);
  }
  flush();
  return { out: out.join(""), strings };
}

/** The text attributes of one tag. */
function convertTag(tag, keyFor, strings) {
  if ( tag.startsWith("<!--") || /^<\/?(script|style)\b/i.test(tag) ) return tag;
  // A value may hold {{localize "KEY"}} (quotes inside mustaches), so mustaches are read whole.
  return tag.replace(new RegExp(`\\b(${ATTRS.join("|")})="((?:\\{\\{[\\s\\S]*?\\}\\}|[^"])*)"`, "g"), (all, name, value) => {
    if ( !hasWords(value) || /\{\{\{/.test(value) ) return all;
    const tokens = value.split(TOKEN).filter(p => p !== "");
    // With block helpers ({{#if}}…{{else}}…): each text piece between them on its own.
    if ( tokens.some(t => t.startsWith("{{") && !SIMPLE.test(t)) ) {
      const pieces = tokens.map(t => {
        if ( t.startsWith("{{") || !hasWords(t) ) return t;
        const v = decode(t).replace(/\s+/g, " ").trim();
        const key = keyFor(v);
        strings[key] = v;
        return t.replace(t.trim(), `{{localize "${key}"}}`);
      });
      return `${name}="${pieces.join("")}"`;
    }
    const { text, params } = runToFormat(tokens);
    const v = decode(text).replace(/\s+/g, " ").trim();
    const key = keyFor(v);
    strings[key] = v;
    return `${name}="{{localize "${key}"${params.map(p => ` ${p.name}=${p.path}`).join("")}}}"`;
  });
}

/** The hard-coded text left in a template (what convertTemplate would still change). */
export function hardCodedInTemplate(src) {
  const found = [];
  convertTemplate(src, text => { found.push(text); return "X"; });
  return found;
}

/**
 * The hard-coded user-facing strings left in code: literals passed to notifications, and English literals for
 * name, hint, label and title keys. Literals that are N5E keys, empty, or have no words are fine.
 */
export function hardCodedInCode(src) {
  const found = [];
  const re = /(?:notifications\??\.(?:warn|info|error)\(\s*|\b(?:name|hint|label|title):\s*)(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
  for ( const m of String(src).matchAll(re) ) {
    const s = m[2];
    if ( !hasWords(s) || /^N5E\./.test(s) || /^TYPES\./.test(s) || /^[a-z][\w.-]*$/.test(s) || /^fa-/.test(s) ) continue;
    found.push(s);
  }
  return found;
}

/** Flat "A.B.C": value → nested object (merging). */
export function setDeep(obj, key, value) {
  const path = key.split(".");
  let o = obj;
  for ( const p of path.slice(0, -1) ) o = o[p] = (o[p] && typeof o[p] === "object" ? o[p] : {});
  o[path.at(-1)] = value;
  return obj;
}

/** Nested → flat. */
export function flatten(obj, prefix = "", out = {}) {
  for ( const [k, v] of Object.entries(obj ?? {}) ) {
    const key = prefix ? `${prefix}.${k}` : k;
    if ( v && typeof v === "object" ) flatten(v, key, out); else out[key] = v;
  }
  return out;
}

/** Foundry's format: "{name}" → data.name. */
export function format(text, data = {}) {
  return String(text).replace(/\{(\w+)\}/g, (all, k) => (k in data ? String(data[k]) : all));
}

/**
 * A key maker for one area: the same text gets the same key; different texts with the same slug get a number.
 * existing: the area's current flat strings (key → text), so re-runs reuse keys.
 */
export function keyMaker(area, existing = {}) {
  const byText = new Map(Object.entries(existing).filter(([k]) => k.startsWith(`${area}.`)).map(([k, v]) => [v, k]));
  const used = new Set(Object.keys(existing));
  return text => {
    if ( byText.has(text) ) return byText.get(text);
    const base = `${area}.${slug(text)}`;
    let key = base, n = 2;
    while ( used.has(key) ) key = `${base}${n++}`;
    used.add(key);
    byText.set(text, key);
    return key;
  };
}
