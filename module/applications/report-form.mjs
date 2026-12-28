/**
 * BUG1 Report window (King 2026-12-24, docs/BUG1_SPEC.md). Any user can send a bug report or a
 * request from inside Foundry. The form builds a Markdown report (rules/report.mjs), shows the details
 * it attaches, and posts it to the N5e relay, which files it as a GitHub issue on the system's repo;
 * a GitHub Action then writes it to docs/reports/. Opens from the character sheet header, the token
 * HUD band and the Game Settings sidebar.
 */
import { t as tr } from "../i18n.mjs";
import { REPORT_RELAY, REPORT_TYPES, REPORT_SEVERITIES, buildReport, reportProblem, contextRows } from "../rules/report.mjs";
import { rules } from "../config/rules.mjs";
import { rule } from "../rules/settings.mjs";
import { recentErrors } from "../workflow/error-log.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export default class ReportForm extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "n5e-report-form",
    tag: "form",
    classes: ["n5e", "n5e-report-window"],
    window: { title: "N5E.Apps.Report.WindowTitle", icon: "fa-solid fa-bug", resizable: true },
    position: { width: 520, height: "auto" },
    form: { handler: ReportForm.#onSubmit, submitOnChange: false, closeOnSubmit: false },
    actions: { reportCopy: ReportForm.#onCopy, reportType: ReportForm.#onType }
  };

  static PARTS = { body: { template: "systems/n5e/templates/apps/report-form.hbs", scrollable: [".n5e-report"] } };

  /** Open the window; source names where it was opened from (an actor, item or place). */
  static open(source = "") {
    const open = foundry.applications.instances.get("n5e-report-form");
    if ( open ) { open.source = source || open.source; return open.render({ force: true }); }
    return new ReportForm({ source }).render({ force: true });
  }

  constructor(options = {}) {
    super(options);
    this.source = options.source ?? "";
    this.values = { type: "bug", severity: "minor", includeErrors: true };
    this.sent = null;
    this.sending = false;
  }

  /** Everything attached automatically (shown before sending). */
  context() {
    const g = globalThis.game ?? {};
    const changed = {};
    for ( const [key, def] of Object.entries(rules) ) {
      const value = rule(key);
      if ( value !== def.default ) changed[def.label ?? key] = def.choices?.[value] ?? value;
    }
    const setting = key => { try { return g.settings.get("n5e", key); } catch { return ""; } };
    const actor = g.user?.character;
    return {
      version: g.system?.version ?? "",
      foundry: g.version ?? g.release?.version ?? "",
      browser: globalThis.navigator?.userAgent ?? "",
      modules: [...(g.modules ?? [])].filter(m => m.active).map(m => `${m.id} ${m.version ?? ""}`.trim()),
      design: actor?.sheet?.constructor?.DESIGN ?? "",
      hudLayout: setting("tokenHudLayout"),
      role: g.user?.isGM ? "GM" : "Player",
      source: this.source,
      rules: changed,
      errors: recentErrors()
    };
  }

  /** @override */
  async _prepareContext() {
    const ctx = this.context();
    const v = this.values;
    // I18N1: the form's labels from lang/en.json; the report itself is sent in English for the developers.
    const opt = (map, sel, area) => Object.entries(map).map(([key, label]) => ({ key, label: tr(`N5E.Report.${area}.${key}`, null, label), selected: key === sel }));
    return {
      v, sent: this.sent, sending: this.sending, bug: v.type === "bug",
      types: opt(REPORT_TYPES, v.type, "Types"), severities: opt(REPORT_SEVERITIES, v.severity, "Severities"),
      details: contextRows(ctx).map(([k, v]) => ({ k, v })),
      errorCount: ctx.errors.length
    };
  }

  /** Keep typed values when the window re-renders. */
  #read() {
    const data = new foundry.applications.ux.FormDataExtended(this.element).object;
    this.values = { ...this.values, ...data, includeErrors: !!data.includeErrors };
    return this.values;
  }

  static #onType(event, target) {
    this.#read();
    this.values.type = target.dataset.type;
    return this.render();
  }

  static async #onCopy() {
    const report = buildReport(this.#read(), this.context());
    await globalThis.game.clipboard.copyPlainText(`# ${report.title}\n\n${report.body}`);
    ui.notifications.info(tr("N5E.Apps.Report.Copied"));
  }

  static async #onSubmit() {
    if ( this.sending ) return;
    const form = this.#read();
    const problem = reportProblem(form);
    if ( problem ) return ui.notifications.warn(problem);
    this.sending = true;
    await this.render();
    try {
      const res = await fetch(REPORT_RELAY, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-N5e-Report": "1" },
        body: JSON.stringify({ ...buildReport(form, this.context()), website: "" })
      });
      const data = await res.json().catch(() => ({}));
      if ( !res.ok || !data.ok ) throw new Error(data.error ?? `The report service answered ${res.status}.`);
      this.sent = { number: data.number, url: data.url };
      ui.notifications.info(tr("N5E.Apps.Report.Sent", { number: data.number }));
    } catch (error) {
      console.warn("n5e | report not sent", error);
      ui.notifications.error(tr("N5E.Apps.Report.NotSent", { error: error.message }));
    } finally {
      this.sending = false;
      await this.render();
    }
  }
}

/** BUG1: a "Report a bug or request" button in the Game Settings sidebar. */
export function registerReportButton() {
  Hooks.on("renderSettings", (app, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if ( !root || root.querySelector(".n5e-report-open") ) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "n5e-report-open";
    button.innerHTML = `<i class="fa-solid fa-bug"></i> Report an N5e bug or request`;
    button.addEventListener("click", () => ReportForm.open("Game Settings"));
    const place = root.querySelector("section.documentation, #settings-documentation, section") ?? root;
    place.append(button);
  });
}
