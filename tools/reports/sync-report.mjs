/**
 * BUG1: run by .github/workflows/reports.yml when a GitHub issue labelled "report" is opened, edited,
 * closed or reopened. Writes docs/reports/<number>-<slug>.md (front matter + the report) and rebuilds
 * docs/reports/INDEX.md. Issue text is untrusted: it is only written into Markdown files, never run.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const slug = title => String(title ?? "").replace(/^\[(Bug|Request)\]\s*/i, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "report";

const yaml = v => JSON.stringify(String(v ?? ""));

/** open | fixed | declined, from the issue's state. */
export function statusOf(issue) {
  if ( issue.state !== "closed" ) return "open";
  return issue.state_reason === "not_planned" ? "declined" : "fixed";
}

const labelled = (issue, prefix) => (issue.labels ?? []).map(l => (typeof l === "string" ? l : l.name))
  .find(n => n?.startsWith(prefix))?.slice(prefix.length) ?? "";

/** The report file's text. */
export function reportFile(issue) {
  const names = (issue.labels ?? []).map(l => (typeof l === "string" ? l : l.name));
  const type = names.includes("request") ? "request" : "bug";
  const title = String(issue.title ?? "").replace(/^\[(Bug|Request)\]\s*/i, "");
  return `---
number: ${issue.number}
title: ${yaml(title)}
type: ${type}
severity: ${labelled(issue, "severity:") || "unknown"}
status: ${statusOf(issue)}
created: ${String(issue.created_at ?? "").slice(0, 10)}
closed: ${String(issue.closed_at ?? "").slice(0, 10)}
url: ${issue.html_url ?? ""}
---

# #${issue.number} ${title}

${String(issue.body ?? "").trim()}
`;
}

/** Front matter of a report file as an object. */
export function frontMatter(text) {
  const m = /^---\n([\s\S]*?)\n---/.exec(text);
  const out = {};
  for ( const row of m?.[1].split("\n") ?? [] ) {
    const i = row.indexOf(":");
    if ( i < 0 ) continue;
    let v = row.slice(i + 1).trim();
    if ( v.startsWith("\"") ) { try { v = JSON.parse(v); } catch { /* keep raw */ } }
    out[row.slice(0, i).trim()] = v;
  }
  return out;
}

/** INDEX.md: open reports first (blocking first), then fixed and declined. */
export function indexFile(entries) {
  const sev = { blocking: 0, annoying: 1, minor: 2 };
  const rank = { open: 0, fixed: 1, declined: 2 };
  const rows = [...entries].sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3)
    || (sev[a.severity] ?? 3) - (sev[b.severity] ?? 3) || Number(b.number) - Number(a.number));
  const cell = v => String(v ?? "").replace(/\|/g, "\\|");
  const open = rows.filter(r => r.status === "open").length;
  return `# N5e reports

Sent from the in-game Report window (BUG1) and synced from GitHub issues labelled \`report\`. ${open} open of ${rows.length}.

| # | Status | Type | Severity | Title | Created |
|---|---|---|---|---|---|
${rows.map(r => `| [${r.number}](${r.file}) | ${r.status} | ${r.type} | ${r.severity} | ${cell(r.title)} | ${r.created} |`).join("\n")}
`;
}

/** Write one issue's file (replacing an older name for the same number) and rebuild the index. */
export function syncIssue(issue, dir) {
  fs.mkdirSync(dir, { recursive: true });
  for ( const f of fs.readdirSync(dir) ) if ( f.startsWith(`${issue.number}-`) ) fs.rmSync(path.join(dir, f));
  fs.writeFileSync(path.join(dir, `${issue.number}-${slug(issue.title)}.md`), reportFile(issue));
  const entries = fs.readdirSync(dir).filter(f => /^\d+-.*\.md$/.test(f))
    .map(file => ({ ...frontMatter(fs.readFileSync(path.join(dir, file), "utf8")), file }));
  fs.writeFileSync(path.join(dir, "INDEX.md"), indexFile(entries));
}

if ( process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]) ) {
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  if ( !event.issue ) process.exit(0);
  syncIssue(event.issue, path.resolve("docs/reports"));
  console.log(`Synced report #${event.issue.number}`);
}
