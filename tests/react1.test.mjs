import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { reactionMode, reactionWindowsOn, reactionPromptsOn, reactFlag, sinceFor, promptState, promptResolved, answerEntry, nextTimeout, promptText, promptKey, cardAsks } from "../module/rules/reaction-prompts.mjs";
import { rules } from "../module/config/rules.mjs";
import { validateIntent, INTENT_TYPES } from "../module/automation/owner-intents.mjs";

const saved = { game: globalThis.game };
afterEach(() => { globalThis.game = saved.game; });

test("REACT1: Reaction mode is a GM choice between both plans", () => {
  assert.deepEqual(Object.keys(rules.reactionMode.choices), ["windows", "prompts", "off"]);
  assert.equal(rules.reactionMode.default, "off");
  assert.equal(rules.reactionWindows, undefined);
  assert.equal(reactionMode(() => "windows"), "windows");
  assert.equal(reactionMode(() => "bogus"), "off");
  assert.ok(reactionWindowsOn(() => "windows") && !reactionWindowsOn(() => "prompts"));
  assert.ok(reactionPromptsOn(() => "prompts") && !reactionPromptsOn(() => "off"));
});

test("REACT1: only attacks and forced saves ask; the attacker is never asked", () => {
  assert.ok(cardAsks(["attack", "damage"]) && cardAsks(["saves"]) && !cardAsks(["effects"]));
  assert.equal(reactFlag({ sections: ["effects"], targets: [{ uuid: "Actor.a" }] }), undefined);
  const f = reactFlag({ sections: ["attack"], targets: [{ uuid: "Actor.a" }, { uuid: "Actor.me" }], actorUuid: "Actor.me", seconds: 60, now: 1000 });
  assert.deepEqual(f, { version: 1, seconds: 60, since: { "Actor~a": 1000 }, answers: {} });
  assert.deepEqual(sinceFor([{ uuid: "Scene.s.Token.t.Actor.x" }], null, 5), { "Scene~s~Token~t~Actor~x": 5 });
});

test("REACT1: states, answers and the timeout (counts as No)", () => {
  const react = reactFlag({ sections: ["saves"], targets: [{ uuid: "Actor.a" }, { uuid: "Actor.b" }], seconds: 10, now: 0 });
  assert.equal(promptState(react, "Actor.a", 1), "waiting");
  assert.equal(promptState(react, "Actor.zz", 1), null);
  assert.ok(promptResolved(null) && !promptResolved("waiting") && !promptResolved("reacting") && promptResolved("timeout"));
  assert.equal(nextTimeout(react, 1), 10000);
  react.answers[promptKey("Actor.a")] = answerEntry(react, "Actor.a", "yes", { userId: "u", now: 2 });
  assert.equal(promptState(react, "Actor.a", 3), "reacting");
  assert.throws(() => answerEntry(react, "Actor.a", "yes", { now: 3 }), /already answered/);
  // REACT1b: "Nothing fits" from the Yes list counts as No.
  assert.equal(answerEntry(react, "Actor.a", "no", { now: 3 }).answer, "no");
  react.answers[promptKey("Actor.a")] = answerEntry(react, "Actor.a", "done", { now: 4 });
  assert.equal(promptState(react, "Actor.a", 5), "done");
  assert.equal(promptState(react, "Actor.b", 10000), "timeout");
  assert.throws(() => answerEntry(react, "Actor.b", "yes", { now: 10001 }), /time to answer/);
  assert.equal(nextTimeout(react, 10001), null);
  const forever = reactFlag({ sections: ["attack"], targets: [{ uuid: "Actor.c" }], seconds: 0, now: 0 });
  assert.equal(promptState(forever, "Actor.c", 1e12), "waiting");
  assert.equal(nextTimeout(forever), null);
});

test("REACT1: prompt text (King's wording)", () => {
  assert.deepEqual(promptText({ actorName: "Blood Dragon", itemName: "Bite", kind: "attack", attack: true }),
    ["Blood Dragon is attacking you with Bite.", "Do you have something to react with, or that triggers with no reaction?"]);
  assert.deepEqual(promptText({ actorName: "Himari", itemName: "Fireball", kind: "jutsu", rank: "C", saves: [{ ability: "Dexterity", dc: 15 }], count: 3 }),
    ["Himari cast Fireball (C-Rank), which forces a Dexterity saving throw (DC 15).", "Do any of them have something to react with, or that triggers with no reaction?"]);
});

test("REACT1: the reactPrompt intent", () => {
  assert.ok(INTENT_TYPES.includes("reactPrompt"));
  assert.deepEqual(validateIntent("reactPrompt", { cardMessageId: "abcdefghijklmnop", targetUuid: "Actor.abcdefghijklmnop", answer: "yes" }),
    { cardMessageId: "abcdefghijklmnop", targetUuid: "Actor.abcdefghijklmnop", answer: "yes" });
  assert.throws(() => validateIntent("reactPrompt", { cardMessageId: "abcdefghijklmnop", targetUuid: "Actor.abcdefghijklmnop", answer: "maybe" }));
});

test("REACT1: the action card asks its targets in prompts mode only", async () => {
  const { cardFlag } = await import("../module/workflow/action-card.mjs");
  const target = { name: "Dragon", actor: { uuid: "Actor.d", img: "", system: { ac: { value: 14 } } }, document: {} };
  const settings = mode => ({ get: (scope, key) => key === "reactionMode" ? mode : key === "reactionTimeoutSeconds" ? 60 : key === "actionCard" ? true : undefined });
  globalThis.game = { user: { id: "u", targets: new Set([target]) }, settings: settings("prompts") };
  const flag = cardFlag({ kind: "attack", actor: { uuid: "Actor.me" } });
  assert.deepEqual(Object.keys(flag.react.since), ["Actor~d"]);
  assert.equal(flag.react.seconds, 60);
  globalThis.game.settings = settings("windows");
  assert.equal(cardFlag({ kind: "attack", actor: { uuid: "Actor.me" } }).react, undefined);
});

test("REACT1: the card waits for unanswered targets and the legacy switch is hidden", () => {
  const src = fs.readFileSync(new URL("../module/workflow/action-card.mjs", import.meta.url), "utf8");
  assert.match(src, /applyPanelHTML\(message, results, ready,/);
  assert.match(src, /promptResolved\(promptState\(card\.react, r\.uuid\)\)\)/);
  const settings = fs.readFileSync(new URL("../module/settings.mjs", import.meta.url), "utf8");
  assert.match(settings, /register\("n5e", "reactionWindows", \{ scope: "world", config: false/);
});
