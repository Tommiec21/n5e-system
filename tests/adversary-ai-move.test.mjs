import test from "node:test";
import assert from "node:assert/strict";
import { planMove } from "../module/rules/adversary-ai/move.mjs";
import { caughtBy } from "../module/rules/adversary-ai/score.mjs";
import { statusOf, buildSubmission } from "../module/rules/adversary-ai/knowledge.mjs";

// Units are placed by their square; x and y are centres in feet.
const unit = (id, side, col, row = 0) => ({ id, name: id, side, x: col * 5 + 2.5, y: row * 5 + 2.5, size: 1, speed: 30, hp: { value: 40, max: 40 } });
const plan = (foeCol, range, temperament = "aggressive", over = {}) => {
  const self = unit("ai", -1, 0);
  const foe = unit("foe", 1, foeCol);
  return planMove({ self, target: foe, range, units: [self, foe], profile: { temperament }, ...over });
};

test("melee: it walks just far enough to reach", () => {
  const m = plan(5, 5);
  assert.deepEqual([m.cost, m.inRange, m.dash], [20, true, false]);
});

test("cautious: it backs off while staying in range", () => {
  const m = plan(5, 30, "cautious");
  assert.deepEqual([m.cost, m.path.at(-1).x, m.inRange], [5, -1, true]);
});

test("a far foe needs a Dash", () => {
  const m = plan(30, 5);
  assert.deepEqual([m.cost, m.dash, m.inRange], [60, true, false]);
});

test("walls hold it in place", () => assert.equal(plan(5, 5, "aggressive", { passable: () => false }).cost, 0));

test("retreating moves away and names who can strike it", () => {
  const m = plan(1, 5, "aggressive", { retreat: true });
  assert.deepEqual([m.cost, m.path.at(-1).x, m.provokes], [30, -6, ["foe"]]);
});

test("a line is aimed at the target", () => {
  const self = unit("ai", -1, 0);
  const inLine = unit("a", 1, 4);
  const beside = unit("b", 1, 4, 4);
  const hit = caughtBy({ area: { shape: "line", size: 60, width: 5 } }, self, inLine, [inLine, beside]);
  assert.deepEqual(hit.map(u => u.id), ["a"]);
});

test("abilities are known, left to the GM, or new", () => {
  const catalog = { abilities: { a: { use: "damage" }, b: { use: "manual" } } };
  assert.deepEqual(["a", "b", "c"].map(id => statusOf(id, { catalog })), ["used", "manual", "new"]);
  assert.equal(statusOf("c", { catalog, tactics: { c: {} } }), "used");
});

test("a submission is a request report with the abilities as JSON", () => {
  const r = buildSubmission([{ id: "x", name: "Homebrew Flash", text: "<p>Blinds.</p>" }], { note: "When surrounded" });
  assert.equal(r.type, "request");
  assert.match(r.body, /When surrounded/);
  assert.match(r.body, /"text": "Blinds\."/);
  assert.equal(buildSubmission([]), null);
});
