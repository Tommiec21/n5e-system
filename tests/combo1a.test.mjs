import test from "node:test";
import { registerLocalize } from "./helpers/i18n.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Handlebars from "handlebars";
import { reactionSections, economyToSpend, reactionStatus } from "../module/rules/reaction-list.mjs";
import { reactFlag, answerEntry, promptKey, promptState, addUse, usedOf } from "../module/rules/reaction-prompts.mjs";
import { validateIntent } from "../module/automation/owner-intents.mjs";
import { registerHelpers } from "../module/applications/helpers.mjs";

const ROOT = path.join(import.meta.dirname, "..");

test("REACT1b: the Yes list shows every feature and jutsu by section, then rank, then name", () => {
  const groups = [
    { key: "core", label: "Actions", pills: [{ name: "Dodge" }] },
    { key: "nin", label: "Ninjutsu", pills: [{ name: "Rasengan", rank: "B" }, { name: "Substitution", rank: "E" }, { name: "Barrier", rank: "B" }] },
    { key: "class", label: "Class", pills: [{ name: "Uncanny Dodge" }, { name: "Deflection" }] },
    { key: "skills", label: "Skills", pills: [{ name: "Hide" }] },
    { key: "feats", label: "Feats", pills: [] }
  ];
  const s = reactionSections(groups);
  assert.deepEqual(s.map(x => x.key), ["nin", "class"], "no basic actions, skills or empty sections");
  assert.deepEqual(s[0].pills.map(p => p.name), ["Substitution", "Barrier", "Rasengan"]);
  assert.deepEqual(s[1].pills.map(p => p.name), ["Deflection", "Uncanny Dodge"]);
  assert.equal(economyToSpend({ economy: "reaction" }), "reaction");
  assert.equal(economyToSpend({ economy: "bonus" }), "bonus");
  assert.equal(economyToSpend({ economy: "other" }), null, "No action spends nothing");
  assert.equal(reactionStatus({ reaction: true }), "Reaction used this round");
  assert.equal(reactionStatus({}), "Reaction available");
});

test("REACT1b: uses are recorded only while reacting; Nothing fits counts as No; the use intent is checked", () => {
  const react = reactFlag({ sections: ["attack"], targets: [{ uuid: "Actor.a" }], now: 0 });
  assert.throws(() => addUse(react, "Actor.a", { itemId: "i1", name: "Deflection" }, 1), /isn't reacting/);
  react.answers[promptKey("Actor.a")] = answerEntry(react, "Actor.a", "yes", { now: 1 });
  const list = addUse(react, "Actor.a", { itemId: "i1", name: "Deflection", auto: true }, 2);
  assert.deepEqual(list, [{ itemId: "i1", name: "Deflection", auto: true, at: 2 }]);
  react.used = { [promptKey("Actor.a")]: list };
  assert.equal(usedOf(react, "Actor.a").length, 1);
  assert.deepEqual(usedOf(react, "Actor.b"), []);
  assert.throws(() => addUse(react, "Actor.a", { name: "x" }, 3), /Nothing to record/);
  react.answers[promptKey("Actor.a")] = answerEntry(react, "Actor.a", "no", { now: 4 });
  assert.equal(promptState(react, "Actor.a", 5), "no");
  assert.deepEqual(validateIntent("reactUse", { cardMessageId: "m1", targetUuid: "Actor.a", itemId: "i1", name: "Deflection", auto: 1 }),
    { cardMessageId: "m1", targetUuid: "Actor.a", itemId: "i1", name: "Deflection", auto: true });
  assert.throws(() => validateIntent("reactUse", { cardMessageId: "m1", targetUuid: "Actor.a", itemId: "bad id!", name: "x" }), /Invalid/);
});

test("REACT1b: the Yes list window shows the prompt, the reaction status, the pills and Done / Nothing fits", () => {
  const hbs = Handlebars.create();
  registerHelpers(hbs);
  registerLocalize(hbs); // I18N1: Foundry's localize helper
  hbs.registerPartial("systems/n5e/templates/parts/action-pill.hbs", fs.readFileSync(path.join(ROOT, "templates/parts/action-pill.hbs"), "utf8"));
  const html = hbs.compile(fs.readFileSync(path.join(ROOT, "templates/apps/reaction-list.hbs"), "utf8"))({
    name: "Nagi", prompt: ["Blood Dragon is attacking you with Bite."], status: "Reaction available", reactionUsed: false,
    sections: [{ key: "class", label: "Class", pills: [{ id: "i1", name: "Deflection", kind: "item", economy: "reaction", tip: "<p>Reduce.</p>" }] }],
    pick: { name: "Deflection", tip: "<p>Reduce the damage.</p>" }, used: [{ name: "Deflection" }], empty: false });
  assert.match(html, /Blood Dragon is attacking you with Bite\./);
  assert.match(html, /Reaction available/);
  assert.match(html, /data-item-id="i1"/);
  assert.match(html, /Reduce the damage\./);
  assert.match(html, /<strong>Used:<\/strong> Deflection/);
  assert.match(html, /data-action="rlNone"/); assert.match(html, /data-action="rlDone"/);
});

test("REACT1c: prompt-mode wiring is in place (Yes opens the list, No/Done opens the save, damage uses the recipe, live AC)", () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const prompts = read("module/workflow/reaction-prompts.mjs");
  assert.match(prompts, /answer === "yes" \) await openReactionList/);
  assert.match(prompts, /openPendingSave\(message, uuid\)/);
  assert.match(prompts, /n5eCardSave: "0"/);
  assert.match(prompts, /flags\.n5e\.reactionFor/);
  const card = read("module/workflow/action-card.mjs");
  assert.match(card, /data-n5e-react-list=/);
  assert.match(card, /Used \$\{usedNames\.join/);
  assert.match(card, /liveCard/);
  assert.match(read("module/workflow/apply-damage.mjs"), /promptReactionPlan\(card\.flags\.n5e\.card, actor\)/);
});
