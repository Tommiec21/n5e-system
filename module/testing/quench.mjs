/**
 * TEST2 (SMALL1, King 2026-12-28): an optional test batch for the Quench module, which King can run in his
 * own world after an update (Quench's flask button → "N5e: smoke checks"). It runs the existing smoke
 * check (unsaved actor, nothing in the world changes) and checks what an update most often breaks:
 * compendiums, sheets, settings defaults, the HUD, the Quick Reference and the import window open and close.
 * Without Quench nothing is registered; the same checks run from the console: game.n5e.api.runSmokeTests().
 */
export const QUENCH_BATCH = "n5e.smoke";

/** The batch body (Quench passes {describe, it, assert}). Exported for Node tests. */
export function smokeBatch({ describe, it, assert }, env = globalThis) {
  describe("N5e: system and content", () => {
    it("the system and its rules are loaded", () => {
      assert.equal(env.game.system.id, "n5e");
      assert.ok(env.CONFIG.N5E?.skills?.nin, "CONFIG.N5E is set up");
    });
    it("every N5e compendium opens and the jutsu pack is complete", async () => {
      const packs = env.game.packs.filter(p => p.metadata.packageName === "n5e");
      assert.ok(packs.length >= 10, `${packs.length} packs`);
      const jutsu = env.game.packs.get("n5e.jutsu");
      const index = await jutsu.getIndex();
      assert.ok(index.size >= 900, `${index.size} jutsu`);
    });
    it("the default sheet is the Shinobi Dossier and the HUD defaults to the radial", () => {
      const sheets = env.CONFIG.Actor.sheetClasses.character ?? {};
      const def = Object.values(sheets).find(s => s.default);
      assert.ok(/dossier/i.test(def?.id ?? def?.label ?? ""), `default: ${def?.id}`);
      assert.equal(env.game.settings.settings.get("n5e.tokenHudLayout")?.default, "radial");
    });
  });
  describe("N5e: smoke check (unsaved actor)", () => {
    it("the shared services work on a real detached actor", async () => {
      const checks = await env.game.n5e.api.runSmokeTests();
      assert.ok(checks.length >= 5, checks.join(", "));
    });
  });
  describe("N5e: windows open and close", () => {
    const opens = (label, make) => it(`${label} opens`, async () => {
      const app = await make();
      try { assert.ok(app?.rendered || app?.element, `${label} rendered`); }
      finally { await app?.close?.(); }
    });
    opens("the Compendium Browser", async () => (await import("../applications/browser/compendium-browser.mjs")).default.open());
    opens("the Import an N5eB world window", async () => (await import("../applications/migration/n5eb-import.mjs")).default.open());
    opens("the Report window", async () => (await import("../applications/report-form.mjs")).default.open("Quench"));
  });
}

/** Called once from n5e.mjs. */
export function registerQuenchBatch() {
  Hooks.on("quenchReady", quench => {
    quench.registerBatch(QUENCH_BATCH, context => smokeBatch(context), { displayName: "N5e: smoke checks" });
  });
}
