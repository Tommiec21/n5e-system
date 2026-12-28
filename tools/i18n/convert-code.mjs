/**
 * I18N1: user-facing literals in code to tr("KEY", data, "English") (t imported as tr) (module/i18n.mjs), English added to lang/en.json.
 * Converts the literals hardCodedInCode finds: notifications and name / hint / label / title values. A template
 * literal's ${expr} becomes {name} with {name: expr}. The English stays inline as the fallback.
 * Usage: node tools/i18n/convert-code.mjs N5E.<Area> <file.mjs> [...]   (prints what it changed; review the diff:
 * static class fields run before translations load, so they need keys Foundry localizes instead)
 */
import fs from "node:fs";
import path from "node:path";
import { hasWords, keyMaker, flatten, setDeep } from "./lib.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const LANG = path.join(ROOT, "lang/en.json");
const SITE = /(notifications\??\.(?:warn|info|error)\(\s*|\b(?:name|hint|label|title):\s*)(["'`])/g;

/** End index of a JS string literal starting at i (the quote), handling ${…} nesting in template literals. */
function literalEnd(src, i) {
  const q = src[i];
  for ( let j = i + 1; j < src.length; j++ ) {
    const c = src[j];
    if ( c === "\\" ) { j++; continue; }
    if ( q === "`" && c === "$" && src[j + 1] === "{" ) {
      let depth = 1; j += 2;
      for ( ; j < src.length && depth; j++ ) {
        if ( src[j] === "{" ) depth++;
        else if ( src[j] === "}" ) depth--;
        else if ( "\"'`".includes(src[j]) ) j = literalEnd(src, j);
      }
      j--; continue;
    }
    if ( c === q ) return j;
  }
  return -1;
}

/** A template literal's body → {text, data: [[name, expr]]}. */
function templateParts(body) {
  const data = [];
  let text = "", i = 0;
  while ( i < body.length ) {
    if ( body[i] === "\\" ) { text += body.slice(i, i + 2); i += 2; continue; }
    if ( body[i] === "$" && body[i + 1] === "{" ) {
      let depth = 1, j = i + 2;
      for ( ; j < body.length && depth; j++ ) {
        if ( body[j] === "{" ) depth++;
        else if ( body[j] === "}" ) depth--;
        else if ( "\"'`".includes(body[j]) ) j = literalEnd(body, j);
      }
      const expr = body.slice(i + 2, j - 1).trim();
      let name = (expr.match(/([A-Za-z_]\w*)\s*\)?\s*$/)?.[1] ?? "value").replace(/^(toLowerCase|toUpperCase|trim|length)$/, "value");
      if ( /\W/.test(expr.replace(/[\w.?]/g, "")) && !/^[\w.?]+$/.test(expr) ) name = /^[\w.?]+\s*\?\?/.test(expr) ? expr.match(/([A-Za-z_]\w*)\s*\?\?/)?.[1] ?? "value" : name;
      // actor.name → actorName, item.name → itemName (clearer for translators than name2).
      const ids = expr.match(/[A-Za-z_]\w*/g) ?? [];
      if ( ["name", "label", "value", "n", "level"].includes(name) && ids.length >= 2 && /^[\w.?]+$/.test(expr) ) {
        const prev = ids[ids.length - 2];
        if ( !["this", "system", "sys"].includes(prev) ) name = prev + name[0].toUpperCase() + name.slice(1);
      }
      let n = name, k = 2;
      while ( data.some(([d, e]) => d === n && e !== expr) ) n = `${name}${k++}`;
      if ( !data.some(([d]) => d === n) ) data.push([n, expr]);
      text += `{${n}}`;
      i = j; continue;
    }
    text += body[i++];
  }
  return { text, data };
}

const unescape = (s, q) => s.replace(new RegExp(`\\\\${q === "`" ? "`" : q}`, "g"), q).replace(/\\n/g, "\n").replace(/\\\\/g, "\\");
const jsString = s => JSON.stringify(s);

export function convertCode(src, keyFor) {
  const strings = {};
  let out = "", last = 0;
  for ( const m of src.matchAll(SITE) ) {
    const start = m.index + m[1].length;
    if ( start < last ) continue;
    const end = literalEnd(src, start);
    if ( end < 0 ) continue;
    const q = src[start];
    const body = src.slice(start + 1, end);
    const { text, data } = q === "`" ? templateParts(body) : { text: body, data: [] };
    const english = unescape(text, q);
    if ( !hasWords(english) || /^N5E\./.test(english) || /^TYPES\./.test(english) || /^[a-z][\w.-]*$/.test(english) || /^fa-/.test(english) || /<[a-z]/i.test(english) ) continue;
    const key = keyFor(english);
    strings[key] = english;
    const dataJs = data.length ? `{ ${data.map(([n, e]) => (n === e ? n : `${n}: ${e}`)).join(", ")} }` : "null";
    out += src.slice(last, start) + `tr(${jsString(key)}, ${dataJs}, ${jsString(english)})`;
    last = end + 1;
  }
  return { out: out + src.slice(last), strings };
}

/** Add `import { t } from ".../i18n.mjs";` to a module file when it isn't there. */
export function withImport(src, file) {
  if ( /import \{[^}]*\btr\b[^}]*\} from "[^"]*i18n\.mjs"/.test(src) ) return src;
  let rel = path.relative(path.dirname(file), path.join(ROOT, "module/i18n.mjs")).replaceAll("\\", "/");
  if ( !rel.startsWith(".") ) rel = `./${rel}`;
  // Imported as tr: many files already use a local `t` (traits, targets, callbacks), which would hide it.
  const line = `import { t as tr } from "${rel}";\n`;
  const i = src.search(/^import /m);
  return i < 0 ? line + src : src.slice(0, i) + line + src.slice(i);
}

if ( import.meta.url === `file://${process.argv[1]}` ) {
  const [area, ...files] = process.argv.slice(2);
  const lang = JSON.parse(fs.readFileSync(LANG, "utf8"));
  const keyFor = keyMaker(area, flatten(lang));
  for ( const f of files ) {
    const full = path.resolve(f);
    const { out, strings } = convertCode(fs.readFileSync(full, "utf8"), keyFor);
    if ( !Object.keys(strings).length ) continue;
    fs.writeFileSync(full, withImport(out, full));
    for ( const [k, v] of Object.entries(strings) ) setDeep(lang, k, v);
    console.log(`${f}: ${Object.keys(strings).length}`);
  }
  fs.writeFileSync(LANG, `${JSON.stringify(lang, null, 2)}\n`);
}
