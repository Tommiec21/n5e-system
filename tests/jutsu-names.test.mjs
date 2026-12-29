import test from "node:test";
import assert from "node:assert/strict";
import { shortJutsuName, fullName } from "../module/rules/jutsu-names.mjs";

test("only a leading 'X Release:' is hidden", () => {
  assert.equal(shortJutsuName("Fire Release: Flame Whip"), "Flame Whip");
  assert.equal(shortJutsuName("Medical Release: Restorative"), "Restorative");
  assert.equal(shortJutsuName("Black Art: False Release"), "Black Art: False Release");
  assert.equal(shortJutsuName("Safety Release"), "Safety Release");
  assert.equal(shortJutsuName("Fire Release:"), "Fire Release:");
});

test("fullName prefers the stored name", () => {
  assert.equal(fullName({ name: "Flame Whip", _source: { name: "Fire Release: Flame Whip" } }), "Fire Release: Flame Whip");
  assert.equal(fullName({ name: "Plain" }), "Plain");
});
