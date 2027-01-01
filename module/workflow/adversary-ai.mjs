/**
 * Adversary AI, Foundry side (docs/ADVERSARY_AI.md). Reads the combat,
 * asks rules/adversary-ai/decide.mjs, and whispers the answer to the GM with drop-downs to change it. On
 * Agree it moves the token, targets, and rolls a chosen weapon attack. Damage is the GM's to apply.
 */
import { decide, choicesFor } from "../rules/adversary-ai/decide.mjs";
import { gap } from "../rules/adversary-ai/score.mjs";
import { optionFrom } from "../rules/adversary-ai/options.mjs";
import { planMove } from "../rules/adversary-ai/move.mjs";
import { statusOf, buildSubmission } from "../rules/adversary-ai/knowledge.mjs";
import { REPORT_RELAY } from "../rules/report.mjs";
import { AI_CHOICES, AI_HINTS, AI_LABELS, normalizeProfile } from "../rules/adversary-ai/profile.mjs";
import { areaOf } from "../rules/area.mjs";
import { effectiveActivities, unarmedFormula } from "../rules/activity-parse.mjs";
import { castBlockers } from "../rules/cast-checks.mjs";
import { isUnarmedStrike } from "../rules/unarmed.mjs";
import { weaponAttackSpec, attackWithWeapon } from "./attack.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const CANNOT_ACT = ["incapacitated", "stunned", "unconscious", "petrified", "dead"];
const HAMPERED = ["prone", "restrained", "grappled", "stunned", "blinded"];
const ITEM_TYPES = ["jutsu", "feat", "feature"];

const data = { catalog: null, tactics: null };
/** The shipped ability catalog and the reviewed tactics (assets/ai). */
async function loadKnowledge() {
  for ( const key of ["catalog", "tactics"] ) {
    if ( data[key] ) continue;
    try { data[key] = await (await fetch(`systems/n5e/assets/ai/${key}.json`)).json(); }
    catch (error) { console.warn(`n5e | adversary AI ${key}`, error); }
  }
  return { catalog: data.catalog ?? {}, tactics: data.tactics ?? {} };
}
const idOf = item => item.system?.identifier || String(item._source?.name ?? item.name).slugify({ strict: true });

function unitFrom(token) {
  const actor = token.actor;
  const sys = actor.system;
  const grid = canvas.scene.grid;
  const feet = grid.distance / grid.size;
  const hp = { value: sys.hp?.value ?? 0, max: sys.hp?.max ?? 0 };
  return {
    id: token.id, name: token.name, side: token.disposition,
    x: (token.x + token.width * grid.size / 2) * feet, y: (token.y + token.height * grid.size / 2) * feet, size: token.width,
    hp, ac: sys.ac?.value ?? 10, saves: Object.fromEntries(Object.entries(sys.saves ?? {}).map(([k, v]) => [k, v.total ?? 0])),
    role: sys.details?.role ?? "none", speed: sys.speed?.walk ?? 30,
    caster: actor.items.some(i => i.type === "jutsu"), threat: Math.min(1, (sys.details?.level ?? sys.level ?? 1) / 20),
    bloodied: hp.value > 0 && hp.value <= hp.max / 2, downed: hp.value <= 0,
    incapacitated: CANNOT_ACT.some(s => actor.statuses?.has(s)), hampered: HAMPERED.some(s => actor.statuses?.has(s))
  };
}

/** The creature's options, plus the names of things only the GM can judge. */
function optionsOf(actor, tactics = {}) {
  const options = [];
  const manual = [];
  const unarmed = unarmedFormula(actor);
  const level = actor.system.details?.level ?? actor.system.level ?? 1;
  const resolve = f => String(f ?? "").replaceAll("@unarmed", `(${unarmed})`).replaceAll("@level", String(level));

  const weapons = actor.items.filter(i => i.type === "weapon" && i.system.equipped !== false && !isUnarmedStrike(i));
  for ( const weapon of [...weapons, null] ) {
    const spec = weaponAttackSpec(actor, weapon);
    if ( spec.refuse ) continue;
    const ranged = weapon?.system.weaponType === "ranged";
    const reach = weapon && "reach" in (weapon.system.properties ?? {}) ? 10 : 5;
    options.push({ id: weapon?.id ?? "unarmed", name: weapon?.name ?? "Unarmed Strike", activation: "action", kind: "damage",
      range: ranged ? weapon.system.range?.value ?? 30 : reach, area: null, cost: 0, attack: spec.bonus,
      average: optionFrom({ activities: [{ type: "damage", damage: { parts: [{ formula: spec.damage.formula }] } }],
        range: { type: "touch" } })?.average ?? 0, usable: !weapon?.getFlag?.("n5e", "jammed") });
  }

  for ( const item of actor.items.filter(i => ITEM_TYPES.includes(i.type)) ) {
    const known = tactics[idOf(item)];
    const s = item.system;
    const jutsu = item.type === "jutsu";
    const activation = known?.activation ?? s.activation?.type ?? "";
    if ( !jutsu && !["action", "bonus"].includes(activation) ) continue;
    const disc = actor.system.disciplines?.[s.discipline === "buki" ? "tai" : s.discipline] ?? {};
    const numbers = jutsu ? { attack: s.live?.attack ?? disc.attack ?? 0, dc: s.live?.dc ?? disc.dc ?? 10 }
      : { attack: actor.system.disciplines?.tai?.attack ?? 0, dc: actor.system.disciplines?.tai?.dc ?? 10 };
    // A reviewed tactic (assets/ai/tactics.json) replaces what the item's own data says.
    const read = optionFrom({ activities: effectiveActivities(item), range: s.target?.range ?? {},
      area: areaOf(s, { rank: s.rank }), numbers, resolve });
    const option = known ? { area: null, average: 0, range: 5, ...read, ...known } : read;
    if ( !option ) { manual.push(item.name); continue; }
    const cost = jutsu && s.cost?.mode === "chakra" ? s.live?.cost ?? s.cost?.value ?? 0 : 0;
    const blocked = jutsu ? castBlockers(actor, item, { rank: s.rank }) : [];
    const max = s.uses?.maxValue ?? 0;
    const spentOut = max > 0 && (s.uses?.spent ?? 0) >= max;
    options.push({ ...option, id: item.id, name: item.name, activation, cost,
      usable: !blocked.length && !spentOut && cost <= (actor.system.cp?.value ?? 0) });
  }
  return { options, manual };
}

export function snapshotFor(token, tactics = {}) {
  const doc = token.document ?? token;
  const units = game.combat.combatants.map(c => c.token).filter(t => t?.actor && t.parent === canvas.scene && (t === doc || !t.hidden)).map(unitFrom);
  const self = units.find(u => u.id === doc.id);
  return { self, units, ...optionsOf(doc.actor, tactics) };
}

/** Walls: may a footprint step from one square to the next? */
function passable(size) {
  const px = canvas.grid.size;
  const centre = c => ({ x: (c.x + size / 2) * px, y: (c.y + size / 2) * px });
  const walls = CONFIG.Canvas.polygonBackends?.move;
  const rect = canvas.dimensions.sceneRect;
  return (a, b) => {
    const to = centre(b);
    if ( !rect.contains(to.x, to.y) ) return false;
    return !walls?.testCollision(centre(a), to, { type: "move", mode: "any" });
  };
}

/** The path for aiming at this target from this far, or null (movement off, hex or gridless). */
function planFor(snapshot, profile, { targetId, range = 5, retreat = false }) {
  if ( profile.movement === "never" || !canvas.grid.isSquare ) return null;
  const { self, units } = snapshot;
  let target = units.find(u => u.id === targetId);
  // Nothing chosen: close on the nearest foe.
  target ??= units.filter(u => u.side !== self.side && u.hp.value > 0).sort((a, b) => gap(self, a) - gap(self, b))[0];
  if ( !target ) return null;
  return planMove({ self, target, range, units, profile, retreat, step: canvas.grid.distance, passable: passable(self.size) });
}

const movementText = move => !move?.cost ? "Stays where it is."
  : `${move.cost} ft${move.dash ? " (a Dash, which uses its action)" : ""}`
    + (move.provokes.length ? `. Provokes: ${move.provokes.join(", ")}; Disengage first to avoid it` : "");

function cardHTML(name, result, move, moved) {
  const line = s => `<li><b>${esc(s.name)}</b> → ${esc(s.targetName)}<br><small>${esc(s.reasons.join(" · "))}</small></li>`;
  const section = (title, rows) => rows.length ? `<p><b>${title}</b></p><ol>${rows.map(line).join("")}</ol>` : "";
  const why = result.trace.filter(t => t.passed).map(t => t.label).join(", ") || "No special case applies";
  return `<div class="n5e-roll-card"><b>${esc(name)}: ${esc(result.label)}</b><br><small>${esc(why)}</small>`
    + (move ? `<p><b>Movement</b>: ${esc(movementText(move))}${moved ? " (already moved)" : ""}</p>` : "")
    + section("Action", result.actions) + section("Bonus action", result.bonus)
    + (!result.actions.length && !result.bonus.length && result.goal !== "skip" ? "<p>Nothing it can use from here.</p>" : "")
    + (result.manual.length ? `<p><small>Yours to judge: ${esc(result.manual.join(", "))}</small></p>` : "")
    + `<div data-n5e-ai-controls></div>`
    + `<p><small>Difficult terrain and elevation are ignored.</small></p></div>`;
}

/** Move a token along a planned path, if it still stands where the plan started. */
async function walk(doc, plan) {
  const px = canvas.grid.size;
  if ( Math.round(doc.x / px) !== plan.from.x || Math.round(doc.y / px) !== plan.from.y ) return false;
  await doc.move(plan.path.map(c => ({ x: c.x * px, y: c.y * px })));
  return true;
}

function setTargets(ids) {
  if ( typeof game.user.updateTokenTargets === "function" ) return game.user.updateTokenTargets(ids);
  for ( const t of canvas.tokens.placeables ) t.setTarget(ids.includes(t.id), { releaseOthers: false, groupSelection: true });
}

/** What the card's drop-downs offer, saved on the message. */
function planData(token, snapshot, profile, result, moved) {
  const name = id => snapshot.units.find(u => u.id === id)?.name ?? "";
  const choices = choicesFor(snapshot, profile).map(c => ({ ...c, targets: c.targets.map(id => ({ id, name: name(id) })) }));
  const pick = row => row ? { id: row.id, target: row.targetId } : { id: "", target: "" };
  return { token: token.uuid, choices, action: pick(result.actions[0]), bonus: pick(result.bonus[0]),
    canMove: !moved && profile.movement !== "never" && canvas.grid.isSquare, retreat: result.goal === "retreat", done: false };
}

/** Whisper the GM what this adversary would do. auto: called at the start of its turn. */
export async function suggestTurn(actor, { auto = false } = {}) {
  if ( !game.user.isGM ) return null;
  const combatant = game.combat?.combatant;
  const token = combatant?.actor === actor ? combatant.token : actor.getActiveTokens?.()[0]?.document;
  if ( !token || !game.combat?.combatants.some(c => c.tokenId === token.id) ) {
    ui.notifications.warn("Adversary AI: put this creature's token into the combat first.");
    return null;
  }
  const { tactics } = await loadKnowledge();
  const profile = normalizeProfile(actor.flags?.n5e?.ai);
  const snapshot = snapshotFor(token, tactics);
  const result = decide(snapshot, profile);
  const top = result.actions[0] ?? result.bonus[0];
  const move = result.goal === "skip" ? null
    : planFor(snapshot, profile, { targetId: top?.targetId, range: top?.range, retreat: result.goal === "retreat" });
  const moved = auto && profile.movement === "auto" && move?.cost ? await walk(token, move) : false;
  const ChatMessageCls = CONFIG.ChatMessage.documentClass;
  await ChatMessageCls.create({ content: cardHTML(token.name, result, move, moved), whisper: ChatMessageCls.getWhisperRecipients("GM").map(u => u.id),
    speaker: ChatMessageCls.getSpeaker({ actor }),
    flags: { n5e: { aiPlan: result.goal === "skip" ? null : planData(token, snapshot, profile, result, moved) } } });
  return result;
}

const option = (value, label, selected) => {
  const o = document.createElement("option");
  o.value = value; o.textContent = label; o.selected = value === selected;
  return o;
};

/** The card's drop-downs and Agree button (built on render, from the message's flags). */
function drawControls(message, box) {
  const plan = message.flags?.n5e?.aiPlan;
  if ( !plan || !game.user.isGM || box.childElementCount ) return;
  const row = (label, name) => {
    const div = document.createElement("div");
    div.className = "form-group";
    const text = document.createElement("label");
    text.textContent = label;
    const select = document.createElement("select");
    select.name = name;
    div.append(text, select);
    box.append(div);
    return select;
  };
  const pair = (label, key, bonus) => {
    const list = plan.choices.filter(c => c.bonus === bonus);
    if ( !list.length ) return null;
    const pickOption = row(label, key);
    const pickTarget = row("Target", `${key}Target`);
    pickOption.append(option("", "None", plan[key].id), ...list.map(c => option(c.id, c.name, plan[key].id)));
    const fill = () => {
      const chosen = list.find(c => c.id === pickOption.value);
      pickTarget.replaceChildren(...(chosen?.targets ?? []).map(t => option(t.id, t.name, plan[key].target)));
      pickTarget.disabled = !chosen;
    };
    pickOption.addEventListener("change", fill);
    fill();
    return () => ({ id: pickOption.value, target: pickTarget.value });
  };
  const action = pair("Action", "action", false);
  const bonus = pair("Bonus action", "bonus", true);
  let movement = null;
  if ( plan.canMove ) {
    movement = row("Movement", "movement");
    movement.append(option("move", "Suggested spot", "move"), option("stay", "Stay put", "move"));
  }
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = plan.done ? "Agreed" : "Agree";
  button.disabled = !!plan.done;
  box.append(button);
  button.addEventListener("click", async event => {
    button.disabled = true;
    const picks = { action: action?.() ?? { id: "", target: "" }, bonus: bonus?.() ?? { id: "", target: "" },
      move: movement?.value === "move" };
    let done = false;
    try { done = await agree(plan, picks, event); }
    catch (error) { console.error("n5e | adversary AI", error); ui.notifications.error(`Adversary AI: ${error.message}`); }
    if ( done ) await message.update({ "flags.n5e.aiPlan.done": true });
    else button.disabled = false;
  });
}

/** Carry out what the GM agreed to. Returns false when nothing happened, so they can try again. */
async function agree(plan, picks, event) {
  const doc = await fromUuid(plan.token);
  if ( !doc?.actor || doc.parent !== canvas.scene || !game.combat ) {
    ui.notifications.warn("Adversary AI: open the scene with this creature's combat first.");
    return false;
  }
  const actor = doc.actor;
  const { tactics } = await loadKnowledge();
  const profile = normalizeProfile(actor.flags?.n5e?.ai);
  // Read the map again: things may have changed since the suggestion.
  const snapshot = snapshotFor(doc, tactics);
  const choices = choicesFor(snapshot, profile);
  const aim = picks.action.id ? picks.action : picks.bonus;
  const choice = aim.id ? choices.find(c => c.id === aim.id && c.targets.includes(aim.target)) : null;
  if ( aim.id && !choice ) {
    ui.notifications.warn("Adversary AI: that choice is no longer possible. Ask for a new suggestion.");
    return false;
  }
  const move = picks.move ? planFor(snapshot, profile, { targetId: choice ? aim.target : null, range: choice?.range, retreat: plan.retreat }) : null;
  if ( move?.cost ) await walk(doc, move);
  if ( !choice ) return true;
  const target = canvas.scene.tokens.get(aim.target);
  await setTargets([aim.target]);

  const weapon = aim.id === "unarmed" ? null : actor.items.get(aim.id);
  if ( aim.id !== "unarmed" && weapon?.type !== "weapon" ) {
    ui.notifications.info(`Adversary AI: ${choice.name} is targeted. Use it from the sheet.`);
    return true;
  }
  if ( move?.cost && move.dash ) {
    ui.notifications.info("Adversary AI: it used its action to Dash, so no attack.");
    return true;
  }
  const after = snapshotFor(doc, tactics);
  if ( gap(after.self, after.units.find(u => u.id === aim.target)) > choice.range ) {
    ui.notifications.warn(`Adversary AI: ${target.name} is out of reach, so no attack was rolled.`);
    return true;
  }
  const message = await attackWithWeapon(actor, weapon, { event, targetActors: [target.actor] });
  // Closed roll dialog: leave the button usable.
  return !!message;
}

/** The GM's profile window. */
export async function editProfile(actor) {
  if ( !game.user.isGM ) return null;
  const profile = normalizeProfile(actor.flags?.n5e?.ai);
  const rows = Object.entries(AI_CHOICES).map(([key, choices]) => `<div class="form-group"><label>${AI_LABELS[key]}</label><select name="${key}">`
    + Object.entries(choices).map(([v, label]) => `<option value="${v}" ${profile[key] === v ? "selected" : ""}>${label}</option>`).join("")
    + `</select>${AI_HINTS[key] ? `<p class="hint">${esc(AI_HINTS[key])}</p>` : ""}</div>`).join("");
  const content = `${rows}<div class="form-group"><label>Suggest on its turn</label><input type="checkbox" name="auto" ${profile.auto ? "checked" : ""}></div>`;
  const form = button => new foundry.applications.ux.FormDataExtended(button.form).object;
  const answer = await foundry.applications.api.DialogV2.wait({ window: { title: `${actor.name}: combat profile` }, content, rejectClose: false,
    position: { width: 480 }, buttons: [
      { action: "save", label: "Save", default: true, callback: (event, button) => ({ profile: form(button) }) },
      { action: "abilities", label: "Abilities", callback: () => ({ abilities: true }) }
    ] });
  if ( answer?.abilities ) return reviewAbilities(actor);
  return answer?.profile ? actor.setFlag("n5e", "ai", normalizeProfile(answer.profile)) : null;
}

/** What the AI can do with each of this adversary's abilities, and sending the rest to N5e. */
export async function reviewAbilities(actor) {
  if ( !game.user.isGM ) return null;
  const { catalog, tactics } = await loadKnowledge();
  const items = actor.items.filter(i => ITEM_TYPES.includes(i.type)).sort((a, b) => a.name.localeCompare(b.name));
  const LABELS = { used: "The AI uses this", manual: "Yours to judge", new: "New to N5e" };
  const rows = items.map(item => {
    const status = statusOf(idOf(item), { catalog, tactics });
    return `<tr><td>${status === "used" ? "" : `<input type="checkbox" name="send.${item.id}">`}</td><td>${esc(item.name)}</td><td>${LABELS[status]}</td></tr>`;
  }).join("");
  const content = `<p>Tick abilities to send to N5e so a later update can teach the AI to use them.</p>
    <p class="hint">What you send (name, rules text, its actions and your note) is posted publicly on the system's GitHub page.</p>
    <div style="max-height:320px;overflow:auto"><table><tbody>${rows || "<tr><td>No abilities.</td></tr>"}</tbody></table></div>
    <div class="form-group stacked"><label>When should it use these?</label><textarea name="note" rows="3"></textarea></div>`;
  const answer = await foundry.applications.api.DialogV2.prompt({ window: { title: `${actor.name}: AI abilities` }, content, rejectClose: false,
    position: { width: 560 }, ok: { label: "Send to N5e", callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object } });
  if ( !answer ) return null;
  const chosen = items.filter(i => answer[`send.${i.id}`]);
  if ( !chosen.length ) { ui.notifications.warn("Adversary AI: nothing was ticked."); return null; }
  return submitAbilities(chosen, answer.note);
}

async function submitAbilities(items, note) {
  const report = buildSubmission(items.map(i => ({ id: idOf(i), name: i._source.name, type: i.type,
    text: i.system.description ?? "", activation: i.system.activation?.type ?? "", range: i.system.target?.range ?? {},
    activities: i.system.activities ?? [] })), { note, version: game.system.version });
  if ( !report ) { ui.notifications.warn("Adversary AI: too much to send at once. Tick fewer abilities."); return null; }
  try {
    const res = await fetch(REPORT_RELAY, { method: "POST", headers: { "Content-Type": "application/json", "X-N5e-Report": "1" },
      body: JSON.stringify({ ...report, website: "" }) });
    const answer = await res.json().catch(() => ({}));
    if ( !res.ok || !answer.ok ) throw new Error(answer.error ?? `The report service answered ${res.status}.`);
    ui.notifications.info(`Adversary AI: sent as report #${answer.number}.`);
    return answer;
  } catch (error) {
    ui.notifications.error(`Adversary AI: not sent. ${error.message}`);
    return null;
  }
}

/** Suggest at the start of a turn for adversaries with "Suggest on its turn" on; the card's controls. */
export function registerAdversaryAI() {
  Hooks.on("updateCombat", (combat, changes) => {
    if ( !("turn" in changes) && !("round" in changes) ) return;
    if ( game.users.activeGM !== game.user || combat !== game.combat || !combat.started ) return;
    const actor = combat.combatant?.actor;
    if ( actor?.type === "npc" && actor.flags?.n5e?.ai?.auto ) {
      void suggestTurn(actor, { auto: true }).catch(error => console.error("n5e | adversary AI", error));
    }
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const box = html.querySelector?.("[data-n5e-ai-controls]");
    if ( box ) drawControls(message, box);
  });
}
