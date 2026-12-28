/** WELCOME1: "What's new since you last looked", from CHANGELOG.md. Pure. */

/** -1, 0 or 1 comparing "0.126.0-alpha.1"-style versions (numbers first, then the pre-release number). */
export function compareVersions(a, b) {
  const parse = v => { const [main, pre = ""] = String(v ?? "").split("-"); return [...main.split(".").map(Number), Number(pre.split(".").pop()) || 0]; };
  const x = parse(a), y = parse(b);
  for ( let i = 0; i < Math.max(x.length, y.length); i++ ) {
    const d = (x[i] || 0) - (y[i] || 0);
    if ( d ) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** CHANGELOG entries newer than `since` (all when since is empty), newest first, at most `limit`. */
export function changesSince(markdown, since = "", limit = 10) {
  const entries = [];
  let cur = null;
  for ( const line of String(markdown ?? "").replace(/\r/g, "").split("\n") ) {
    const head = line.match(/^## ([0-9][^\s]*)(?:\s+[—-]\s+(.*))?$/);
    if ( head ) {
      cur = { version: head[1], title: (head[2] ?? "").trim(), lines: [] };
      entries.push(cur);
      continue;
    }
    if ( cur ) cur.lines.push(line);
  }
  return entries.filter(e => !since || compareVersions(e.version, since) > 0).slice(0, limit)
    .map(e => ({ version: e.version, title: e.title, body: e.lines.join("\n").trim() }));
}

/** Does the splash open for this user? Hidden only for the exact version they ticked it for. */
export function splashDue(version, hiddenFor) {
  return String(hiddenFor ?? "") !== String(version ?? "");
}
