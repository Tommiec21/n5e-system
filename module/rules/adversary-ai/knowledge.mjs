/**
 * Adversary AI knowledge (pure). assets/ai/catalog.json lists every shipped ability and what the AI can do
 * with it (tools/content/build-ai-catalog.mjs); assets/ai/tactics.json holds reviewed entries added by
 * later updates, including abilities GMs submitted.
 */

/** "used" | "manual" (shipped, GM judges) | "new" (not shipped). */
export function statusOf(id, { catalog = {}, tactics = {} } = {}) {
  if ( Object.hasOwn(tactics, id) ) return "used";
  const entry = catalog.abilities?.[id];
  if ( !entry ) return "new";
  return entry.use === "manual" ? "manual" : "used";
}

const plain = html => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/**
 * A "request" report for the relay (module/rules/report.mjs) carrying the abilities as JSON.
 * @returns {object|null} null when it would be too long to send
 */
export function buildSubmission(abilities, { note = "", version = "" } = {}) {
  if ( !abilities.length ) return null;
  const list = abilities.map(a => ({ ...a, text: plain(a.text).slice(0, 3000) }));
  const json = JSON.stringify(list, null, 1).replace(/```/g, "'''");
  const body = [`**Adversary AI ability submission** (${list.length})`,
    `### When to use them\n\n${plain(note) || "(no note)"}`,
    `### Abilities\n\n\`\`\`json\n${json}\n\`\`\``].join("\n\n");
  if ( body.length > 19000 ) return null;
  return { type: "request", severity: "minor", title: `Adversary AI abilities (${list.length})`, version, body };
}
