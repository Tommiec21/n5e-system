import test from "node:test";
import assert from "node:assert/strict";
import { weightedFace, rollsWeighted } from "../module/rules/weighted-d20.mjs";

test("the weighted d20 has the agreed odds", () => {
  const n = 120000, count = Array(21).fill(0);
  for ( let i = 0; i < n; i++ ) count[weightedFace((i + 0.5) / n)]++;
  const pct = faces => faces.reduce((s, f) => s + count[f], 0) / n * 100;
  assert.ok(Math.abs(pct([1]) - 5) < 0.01);
  assert.equal(pct([2, 3]), 0);
  for ( const f of [4, 5, 6, 7, 8] ) assert.ok(Math.abs(pct([f]) - 5) < 0.01, `face ${f}`);
  for ( let f = 9; f <= 20; f++ ) assert.ok(Math.abs(pct([f]) - 70 / 12) < 0.01, `face ${f}`);
  assert.equal(count.reduce((a, b) => a + b), n);
});

test("only enemy Elite and Solo adversaries roll it", () => {
  const npc = (cls, over = {}) => ({ type: "npc", system: { details: { build: "adversary", class: cls }, ...over } });
  assert.deepEqual(["minion", "standard", "elite", "solo"].map(c => rollsWeighted(npc(c))), [false, false, true, true]);
  assert.equal(rollsWeighted(npc("solo", { allied: true })), false);
  assert.equal(rollsWeighted({ type: "character", system: {} }), false);
});
