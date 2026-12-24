import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildReport, contextRows, contextSection, errorsSection, reportProblem, REPORT_RELAY } from "../module/rules/report.mjs";
import { logError, recentErrors, clearErrors } from "../module/workflow/error-log.mjs";
import { slug, statusOf, reportFile, frontMatter, indexFile, syncIssue } from "../tools/reports/sync-report.mjs";
import relay, { validate, issueFrom, clean } from "../tools/report-relay/worker.js";

const ctx = { version: "0.117.0-alpha.1", foundry: "13.351", role: "Player", design: "dossier", modules: ["dice-so-nice 5.0"],
  rules: { "Reaction mode": "Target reaction prompts" }, source: "Token HUD: Kaito", errors: [{ time: "12:00:01", message: "boom", stack: "at x" }] };

test("BUG1: a bug report has every section, the details table and (when ticked) the errors", () => {
  const r = buildReport({ type: "bug", severity: "blocking", title: " Rasengan free ", what: "It spent no chakra at all.", expected: "4 CP spent", steps: "1. Cast", includeErrors: true }, ctx);
  assert.equal(r.title, "Rasengan free");
  assert.equal(r.severity, "blocking");
  assert.equal(r.version, "0.117.0-alpha.1");
  for ( const part of ["**Type:** Bug · **Severity:** Blocks play", "### What happened", "### What I expected", "### Steps to reproduce", "| Rule settings changed | Reaction mode: Target reaction prompts |", "Recent console errors (1)"] ) assert.ok(r.body.includes(part), part);
  const quiet = buildReport({ type: "bug", severity: "minor", title: "x y z", what: "Something odd here.", includeErrors: false }, ctx);
  assert.ok(!quiet.body.includes("console errors"));
  assert.ok(!quiet.body.includes("### What I expected"), "empty sections are left out");
});

test("BUG1: a request uses request wording; unknown type and severity fall back", () => {
  const r = buildReport({ type: "request", severity: "annoying", title: "Amps on token", what: "Show amps on the token.", steps: "Easier to track" }, {});
  assert.ok(r.body.includes("### What I'd like") && r.body.includes("### Why it would help"));
  assert.ok(!r.body.includes("### Details"));
  const odd = buildReport({ type: "x", severity: "y", title: "abc", what: "1234567890" });
  assert.equal(odd.type, "bug"); assert.equal(odd.severity, "minor");
});

test("BUG1: the details rows match the table, and pipes can't break it", () => {
  const rows = contextRows({ ...ctx, source: "a | b" });
  assert.deepEqual(rows[0], ["N5e", "0.117.0-alpha.1"]);
  assert.ok(contextSection({ source: "a | b" }).includes("a \\| b"));
  assert.ok(!errorsSection([{ time: "t", message: "```x" }]).includes("```x"));
});

test("BUG1: the form asks for a title and a description before sending", () => {
  assert.match(reportProblem({ title: "a", what: "long enough text" }), /title/);
  assert.match(reportProblem({ title: "Good title", what: "short" }), /Describe/);
  assert.equal(reportProblem({ title: "Good title", what: "long enough text" }), "");
  assert.match(REPORT_RELAY, /^https:\/\/n5e-reports\./);
});

test("BUG1: the error log keeps the last 20 errors with short stacks", () => {
  clearErrors();
  for ( let i = 0; i < 25; i++ ) logError(["n5e |", new Error(`e${i}`)]);
  const list = recentErrors();
  assert.equal(list.length, 20);
  assert.match(list[0].message, /e5$/);
  assert.ok(list[19].stack.split("\n").length <= 5);
  clearErrors();
});

test("BUG1: the relay validates, strips mentions and files an issue", async () => {
  assert.equal(validate({ type: "bug", severity: "minor", title: "Okay", body: "long enough text" }), null);
  assert.match(validate({ type: "bug", severity: "minor", title: "Okay", body: "long enough text", website: "spam" }), /Rejected/);
  assert.equal(clean("@king hi", 50), "@\u200bking hi");
  const issue = issueFrom({ type: "request", severity: "annoying", title: "T", body: "b", version: "1" });
  assert.deepEqual(issue.labels, ["report", "request", "severity:annoying"]);
  assert.ok(issue.body.includes("Sent from the N5e in-game reporter (N5e 1)"));
  const realFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (url, init) => { sent = { url, init }; return new Response(JSON.stringify({ number: 7, html_url: "u" }), { status: 201 }); };
  try {
    const req = (headers, body) => new Request("https://relay/", { method: "POST", headers, body: JSON.stringify(body) });
    const ok = await relay.fetch(req({ "X-N5e-Report": "1", "CF-Connecting-IP": "1.1.1.1" }, { type: "bug", severity: "minor", title: "Title", body: "long enough text" }), { GITHUB_TOKEN: "t" });
    assert.equal(ok.status, 201);
    assert.equal((await ok.json()).number, 7);
    assert.match(sent.url, /repos\/Tommiec21\/n5e-system\/issues$/);
    assert.equal(sent.init.headers.Authorization, "Bearer t");
    assert.equal((await relay.fetch(req({}, {}), { GITHUB_TOKEN: "t" })).status, 403);
    for ( let i = 0; i < 4; i++ ) await relay.fetch(req({ "X-N5e-Report": "1", "CF-Connecting-IP": "2.2.2.2" }, { type: "bug", severity: "minor", title: "Title", body: "long enough text" }), { GITHUB_TOKEN: "t" });
    const limited = await relay.fetch(req({ "X-N5e-Report": "1", "CF-Connecting-IP": "2.2.2.2" }, { type: "bug", severity: "minor", title: "Title", body: "long enough text" }), { GITHUB_TOKEN: "t" });
    assert.equal(limited.status, 201, "5th in the hour still allowed");
    const sixth = await relay.fetch(req({ "X-N5e-Report": "1", "CF-Connecting-IP": "2.2.2.2" }, { type: "bug", severity: "minor", title: "Title", body: "long enough text" }), { GITHUB_TOKEN: "t" });
    assert.equal(sixth.status, 429);
  } finally { globalThis.fetch = realFetch; }
});

test("BUG1: the Action writes each report as Markdown and keeps the index sorted", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "n5e-reports-"));
  const base = { html_url: "https://github.com/x/1", created_at: "2026-12-24T19:00:00Z", body: "Body text", state: "open" };
  syncIssue({ ...base, number: 1, title: "[Bug] Rasengan: free!", labels: [{ name: "report" }, { name: "bug" }, { name: "severity:minor" }] }, dir);
  syncIssue({ ...base, number: 2, title: "[Bug] Sheet crashes", labels: ["report", "bug", "severity:blocking"] }, dir);
  syncIssue({ ...base, number: 1, title: "[Bug] Rasengan is free", state: "closed", state_reason: "completed", closed_at: "2026-12-25T00:00:00Z", labels: ["report", "bug", "severity:minor"] }, dir);
  const files = fs.readdirSync(dir).sort();
  assert.deepEqual(files, ["1-rasengan-is-free.md", "2-sheet-crashes.md", "INDEX.md"]);
  const fm = frontMatter(fs.readFileSync(path.join(dir, "1-rasengan-is-free.md"), "utf8"));
  assert.equal(fm.status, "fixed"); assert.equal(fm.title, "Rasengan is free"); assert.equal(fm.closed, "2026-12-25");
  const index = fs.readFileSync(path.join(dir, "INDEX.md"), "utf8");
  assert.ok(index.indexOf("Sheet crashes") < index.indexOf("Rasengan is free"), "open before fixed");
  assert.match(index, /1 open of 2/);
  assert.equal(slug("[Request] Show AMPS!!"), "show-amps");
  assert.equal(statusOf({ state: "closed", state_reason: "not_planned" }), "declined");
  assert.ok(reportFile({ number: 3, title: "x", labels: [] }).includes("severity: unknown"));
  assert.ok(indexFile([]).includes("0 open of 0"));
});
