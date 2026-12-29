import { test } from "node:test";
import assert from "node:assert/strict";
import { radialPanelLayout, hotbarPlacement, cardText } from "../module/view-models/token-hud.mjs";

const vitals = { w: 270, h: 300 }, list = { w: 320, h: 320 };
const view = { left: 60, top: 8, right: 1300, bottom: 800 };
const overlap = (a, aw, ah, b, bw, bh) => a.left < b.left + bw && b.left < a.left + aw && a.top < b.top + bh && b.top < a.top + ah;
const inside = (p, w, h) => p.left >= view.left && p.top >= view.top && p.left + w <= view.right && p.top + h <= view.bottom;

test("HUDFIX1: token in the middle keeps stats left and list right of the ring", () => {
  const at = radialPanelLayout({ token: { x: 680, y: 400 }, vitals, list, view });
  assert.equal(at.vitals.left, 680 - 240 - 270);
  assert.equal(at.list.left, 680 + 240);
});

test("HUDFIX1: near any edge the panels stay on screen and never overlap", () => {
  for ( const token of [{ x: 233, y: 210 }, { x: 1200, y: 400 }, { x: 680, y: 30 }, { x: 680, y: 790 }, { x: 70, y: 790 }] ) {
    const at = radialPanelLayout({ token, vitals, list, view });
    const lh = at.list.maxHeight ?? list.h;
    assert.ok(inside(at.vitals, vitals.w, vitals.h), `stats on screen at ${JSON.stringify(token)}`);
    assert.ok(inside(at.list, list.w, lh), `list on screen at ${JSON.stringify(token)}`);
    assert.ok(!overlap(at.vitals, vitals.w, vitals.h, at.list, list.w, lh), `no overlap at ${JSON.stringify(token)}`);
  }
});

test("HUDFIX1: a token near the left edge puts both panels on the right", () => {
  const at = radialPanelLayout({ token: { x: 233, y: 400 }, vitals, list, view });
  assert.ok(at.list.left >= 233 + 240 && at.vitals.left >= at.list.left + list.w);
});

test("HUDFIX: a dragged smart hotbar stays on screen; nothing saved changes nothing", () => {
  const view = { winW: 1200, winH: 800, height: 150 };
  assert.deepEqual(hotbarPlacement({}, view), {});
  assert.deepEqual(hotbarPlacement({ left: 200, bottom: 90, width: 700 }, view), { width: 700, left: 200, bottom: 90 });
  assert.deepEqual(hotbarPlacement({ left: 5000, bottom: -50, width: 100 }, view), { width: 520, left: 668, bottom: 4 });
  assert.equal(hotbarPlacement({ width: 9000 }, view).width, 1184);
  assert.equal(hotbarPlacement({ bottom: 9000 }, view).bottom, 646);
});

test("HUDFIX: card text keeps only what fits, and never cuts a sentence", () => {
  assert.equal(cardText("Move twice your speed."), "Move twice your speed.");
  assert.equal(cardText("Short one. " + "x".repeat(200) + "."), "Short one.");
  assert.equal(cardText("x".repeat(200) + "."), "");
  assert.equal(cardText("A long line that was already cut…"), "");
  assert.equal(cardText("Attack · 5d4 piercing · CON save or Weakened", 25), "Attack · 5d4 piercing");
});
