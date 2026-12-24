/**
 * BUG1 in-game reports (King 2026-12-24, docs/BUG1_SPEC.md): pure helpers that turn the Report form
 * into the Markdown report the relay files as a GitHub issue (tools/report-relay/worker.js).
 */

/** The Cloudflare Worker that files reports on GitHub. */
export const REPORT_RELAY = "https://n5e-reports.tommiec22.workers.dev";

export const REPORT_TYPES = { bug: "Bug", request: "Request" };
export const REPORT_SEVERITIES = { minor: "Minor", annoying: "Annoying", blocking: "Blocks play" };

const line = v => String(v ?? "").trim();

/** One Markdown section, or "" when empty. */
function section(title, text) {
  const t = line(text);
  return t ? `### ${title}\n\n${t}\n` : "";
}

/**
 * Build the report sent to the relay.
 * @param {object} form    {type, severity, title, what, expected, steps, includeErrors}
 * @param {object} context {version, foundry, browser, modules[], design, hudLayout, rules{}, source, errors[]}
 */
export function buildReport(form, context = {}) {
  const type = REPORT_TYPES[form.type] ? form.type : "bug";
  const severity = REPORT_SEVERITIES[form.severity] ? form.severity : "minor";
  const bug = type === "bug";
  const parts = [
    `**Type:** ${REPORT_TYPES[type]} · **Severity:** ${REPORT_SEVERITIES[severity]}\n`,
    section(bug ? "What happened" : "What I'd like", form.what),
    bug ? section("What I expected", form.expected) : "",
    section(bug ? "Steps to reproduce" : "Why it would help", form.steps),
    contextSection(context),
    form.includeErrors && context.errors?.length ? errorsSection(context.errors) : ""
  ];
  return { type, severity, title: line(form.title), version: line(context.version), body: parts.filter(Boolean).join("\n") };
}

/** The automatic details as [label, value] rows (shown in the form and sent in the report). */
export function contextRows(c = {}) {
  const rows = [
    ["N5e", c.version], ["Foundry", c.foundry], ["Browser", c.browser], ["Sheet design", c.design],
    ["HUD layout", c.hudLayout], ["Opened from", c.source], ["User role", c.role]
  ].filter(([, v]) => line(v));
  const rules = Object.entries(c.rules ?? {}).map(([k, v]) => `${k}: ${v}`).join(", ");
  if ( rules ) rows.push(["Rule settings changed", rules]);
  if ( c.modules?.length ) rows.push(["Active modules", c.modules.join(", ")]);
  return rows.map(([k, v]) => [k, line(v)]);
}

/** The automatic details, as a small table. */
export function contextSection(c = {}) {
  const rows = contextRows(c);
  if ( !rows.length ) return "";
  const esc = v => v.replace(/\|/g, "\\|").replace(/\n/g, " ");
  return `### Details\n\n| | |\n|---|---|\n${rows.map(([k, v]) => `| ${k} | ${esc(v)} |`).join("\n")}\n`;
}

/** Recent console errors, newest last, in a collapsed block. */
export function errorsSection(errors) {
  const text = errors.map(e => `[${e.time}] ${e.message}${e.stack ? `\n${e.stack}` : ""}`).join("\n\n").replace(/```/g, "'''");
  return `<details><summary>Recent console errors (${errors.length})</summary>\n\n\`\`\`\n${text}\n\`\`\`\n\n</details>\n`;
}

/** Form check before sending: an error message, or "". */
export function reportProblem(form) {
  const title = line(form.title);
  if ( title.length < 3 ) return "Give the report a short title.";
  if ( title.length > 120 ) return "The title is over 120 characters.";
  if ( line(form.what).length < 10 ) return "Describe what happened (or what you'd like) in a sentence or two.";
  return "";
}
