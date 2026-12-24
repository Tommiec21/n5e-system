/**
 * N5e report relay (BUG1) — a Cloudflare Worker.
 *
 * Receives bug reports and requests from the N5e system's in-game Report form and files each one as a
 * GitHub issue labelled "report". A GitHub Action in the repo then writes it to docs/reports/ as Markdown.
 *
 * Setup (Cloudflare dashboard):
 *   - Paste this file as the Worker's code and Deploy.
 *   - Settings → Variables and Secrets → add Secret GITHUB_TOKEN (fine-grained token: n5e-system only,
 *     Issues read/write).
 *   - Optional: Variable REPO (default "Tommiec21/n5e-system").
 *   - Optional: a KV namespace bound as RATE for a stronger per-address limit.
 */

const DEFAULT_REPO = "Tommiec21/n5e-system";
const TYPES = new Set(["bug", "request"]);
const SEVERITIES = new Set(["minor", "annoying", "blocking"]);
const LIMITS = { title: 120, body: 20000, perHour: 5 };
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-N5e-Report",
  "Access-Control-Max-Age": "86400"
};

const memoryHits = new Map();

function reply(status, data) {
  return new Response(JSON.stringify(data), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

/** Strips @mentions (no pings) and HTML comments; trims and caps length. */
export function clean(text, max) {
  return String(text ?? "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/@(?=[A-Za-z0-9-])/g, "@\u200b")
    .trim()
    .slice(0, max);
}

/** Checks a report's shape; returns an error message or null. */
export function validate(report) {
  if ( !report || typeof report !== "object" ) return "Report must be a JSON object.";
  if ( report.website ) return "Rejected."; // Honeypot field, left empty by the real form.
  if ( !TYPES.has(report.type) ) return "Type must be bug or request.";
  if ( !SEVERITIES.has(report.severity) ) return "Severity must be minor, annoying or blocking.";
  const title = String(report.title ?? "").trim();
  if ( title.length < 3 || title.length > LIMITS.title ) return `Title must be 3-${LIMITS.title} characters.`;
  const body = String(report.body ?? "").trim();
  if ( body.length < 10 ) return "Please describe what happened.";
  if ( body.length > LIMITS.body ) return `Report is over ${LIMITS.body} characters.`;
  return null;
}

/** Builds the GitHub issue from a validated report. */
export function issueFrom(report) {
  const kind = report.type === "bug" ? "Bug" : "Request";
  const version = clean(report.version, 40);
  return {
    title: `[${kind}] ${clean(report.title, LIMITS.title)}`,
    body: `${clean(report.body, LIMITS.body)}\n\n---\n_Sent from the N5e in-game reporter${version ? ` (N5e ${version})` : ""}._`,
    labels: ["report", report.type, `severity:${report.severity}`]
  };
}

async function overLimit(ip, env) {
  const hour = Math.floor(Date.now() / 3600000);
  const key = `${ip}:${hour}`;
  if ( env.RATE ) {
    const n = Number(await env.RATE.get(key)) || 0;
    if ( n >= LIMITS.perHour ) return true;
    await env.RATE.put(key, String(n + 1), { expirationTtl: 3700 });
    return false;
  }
  for ( const k of memoryHits.keys() ) if ( !k.endsWith(`:${hour}`) ) memoryHits.delete(k);
  const n = memoryHits.get(key) ?? 0;
  if ( n >= LIMITS.perHour ) return true;
  memoryHits.set(key, n + 1);
  return false;
}

export default {
  async fetch(request, env) {
    if ( request.method === "OPTIONS" ) return new Response(null, { status: 204, headers: CORS });
    if ( request.method === "GET" ) return reply(200, { ok: true, service: "n5e-report-relay" });
    if ( request.method !== "POST" ) return reply(405, { ok: false, error: "POST only." });
    if ( request.headers.get("X-N5e-Report") !== "1" ) return reply(403, { ok: false, error: "Not an N5e report." });
    if ( !env.GITHUB_TOKEN ) return reply(500, { ok: false, error: "Relay is missing its GitHub token." });

    let report;
    try { report = await request.json(); }
    catch { return reply(400, { ok: false, error: "Report must be JSON." }); }
    const problem = validate(report);
    if ( problem ) return reply(400, { ok: false, error: problem });

    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    if ( await overLimit(ip, env) ) return reply(429, { ok: false, error: "Too many reports this hour. Please try again later." });

    const res = await fetch(`https://api.github.com/repos/${env.REPO || DEFAULT_REPO}/issues`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "n5e-report-relay",
        "Content-Type": "application/json"
      },
      body: JSON.stringify(issueFrom(report))
    });
    if ( !res.ok ) return reply(502, { ok: false, error: `GitHub refused the report (${res.status}).` });
    const issue = await res.json();
    return reply(201, { ok: true, number: issue.number, url: issue.html_url });
  }
};
