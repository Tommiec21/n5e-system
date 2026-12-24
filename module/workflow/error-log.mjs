/**
 * BUG1: a small running log of recent console errors, attached to in-game reports when the sender
 * leaves "Include recent errors" ticked. Keeps the last 20 in memory only; nothing is stored or sent
 * unless a report is sent.
 */
const MAX = 20;
const entries = [];
let installed = false;

const text = v => (v instanceof Error ? v.message : typeof v === "string" ? v : (() => { try { return JSON.stringify(v); } catch { return String(v); } })());

/** Record one error. */
export function logError(parts) {
  const list = Array.isArray(parts) ? parts : [parts];
  const err = list.find(p => p instanceof Error);
  entries.push({
    time: new Date().toISOString().slice(11, 19),
    message: list.map(text).join(" ").slice(0, 500),
    stack: err?.stack ? String(err.stack).split("\n").slice(1, 6).join("\n") : ""
  });
  if ( entries.length > MAX ) entries.splice(0, entries.length - MAX);
}

/** A copy of the recent errors, oldest first. */
export function recentErrors() { return entries.map(e => ({ ...e })); }

export function clearErrors() { entries.length = 0; }

/** Start listening (once): console.error, uncaught errors and unhandled promise rejections. */
export function installErrorLog(target = globalThis) {
  if ( installed ) return;
  installed = true;
  const original = target.console?.error?.bind(target.console);
  if ( original ) target.console.error = (...args) => { try { logError(args); } catch { /* never break logging */ } return original(...args); };
  target.addEventListener?.("error", e => logError(e.error ?? e.message));
  target.addEventListener?.("unhandledrejection", e => logError(e.reason ?? "Unhandled promise rejection"));
}
