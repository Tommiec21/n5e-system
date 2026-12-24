# BUG1: in-game bug and request reports

King 2026-12-24: users of any group running N5e can send bug reports and requests from inside Foundry;
each becomes a Markdown file in this repo.

## Flow
1. **Report window** (module/applications/report-form.mjs, templates/apps/report-form.hbs). Opens from the
   character sheet header (Report), the token HUD band (bug icon) and Game Settings (Report an N5e bug or request).
   Fields: Bug / Request, title, what happened (what you'd like), what you expected, steps (why it would help),
   severity (Minor / Annoying / Blocks play), Include recent console errors (ticked by default).
   Details sent are listed in the window: N5e / Foundry / browser versions, user role, sheet design, HUD layout,
   where it was opened from (actor name and UUID), rule settings changed from the defaults, active modules.
   Copy report copies the Markdown when sending isn't possible.
2. **Relay** (tools/report-relay/worker.js, a Cloudflare Worker at https://n5e-reports.tommiec22.workers.dev).
   Holds the GitHub token (secret GITHUB_TOKEN: fine-grained, n5e-system only, Issues read/write).
   Accepts only POSTs with the X-N5e-Report header; checks type, severity, title 3-120, body 10-20000;
   honeypot field; 5 reports per address per hour (in memory, or KV bound as RATE); strips @mentions.
   Files a GitHub issue: "[Bug] / [Request] title", labels report, bug|request, severity:<level>.
3. **Reports Action** (.github/workflows/reports.yml, tools/reports/sync-report.mjs). On issues opened,
   edited, closed, reopened or labelled "report" (or carrying the reporter's footer): writes
   docs/reports/<number>-<slug>.md (front matter: number, title, type, severity, status open/fixed/declined,
   created, closed, url) and rebuilds docs/reports/INDEX.md (open first, blocking first). Commits with
   [skip ci]; commits made with the Action's token never start CI or a release.

## Decisions (defaults Claude chose; King can change)
- Every user can send. Console errors attached with a visible checkbox, ticked by default. No screenshots yet
  (would need Contents write on the token).

## Progress log
- 2026-12-24 King set up the Cloudflare Worker (it answers). Claude built BUG1a (0.117.0-alpha.1).
