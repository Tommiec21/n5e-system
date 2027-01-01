/**
 * Adversary AI, Foundry side (docs/ADVERSARY_AI.md). Reads the combat,
 * asks rules/adversary-ai/decide.mjs, and whispers the answer to the GM. It can move the token (on a
 * click, or by itself when the profile says so). It rolls nothing.
 */
import { decide } from "../rules/adversary-ai/decide.mjs";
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
import { weaponAttackSpec } from "./attack.mjs";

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

/** Where this turn's movement should take it, or null. Square grids only. */
function moveFor(snapshot, result, profile) {
  if ( profile.movement === "never" || result.goal === "skip" || !canvas.grid.isSquare ) return null;
  const { self, units } = snapshot;
  const foes = units.filter(u => u.side !== self.side && u.hp.value > 0);
  const top = result.actions[0] ?? result.bonus[0];
  let target = top ? units.find(u => u.id === top.targetId) : null;
  let range = top?.range ?? 5;
  if ( !target ) {
    target = foes.slice().sort((a, b) => gap(self, a) - gap(self, b))[0];
    range = 5;
  }
  if ( !target ) return null;
  return planMove({ self, target, range, units, profile, retreat: result.goal === "retreat",
    step: canvas.grid.distance, passable: passable(self.size) });
}

function cardHTML(name, result, move, moved) {
  const line = s => `<li><b>${esc(s.name)}</b> → ${esc(s.targetName)}<br><small>${esc(s.reasons.join(" · "))}</small></li>`;
  const section = (title, rows) => rows.length ? `<p><b>${title}</b></p><ol>${rows.map(line).join("")}</ol>` : "";
  const why = result.trace.filter(t => t.passed).map(t => t.label).join(", ") || "No special case applies";
  let movement = "";
  if ( move?.cost ) {
    movement = `<p><b>Movement</b>: ${move.cost} ft${move.dash ? " (a Dash, which uses its action)" : ""}</p>`
      + (move.provokes.length ? `<p><small>Provokes: ${esc(move.provokes.join(", "))}. Disengage first to avoid it.</small></p>` : "")
      + (moved ? "<p><small>Token moved.</small></p>" : `<button type="button" data-n5e-ai-move>Move token</button>`);
  }
  return `<div class="n5e-roll-card"><b>${esc(name)}: ${esc(result.label)}</b><br><small>${esc(why)}</small>`
    + movement + section("Action", result.actions) + section("Bonus action", result.bonus)
    + (!result.actions.length && !result.bonus.length && result.goal !== "skip" ? "<p>Nothing it can use from here.</p>" : "")
    + (result.manual.length ? `<p><small>Yours to judge: ${esc(result.manual.join(", "))}</small></p>` : "")
    + `<p><small>Nothing is rolled. Difficult terrain and elevation are ignored.</small></p></div>`;
}

/** Move a token along a planned path, if it still stands where the plan started. */
async function walk(doc, plan) {
  const px = canvas.grid.size;
  if ( Math.round(doc.x / px) !== plan.from.x || Math.round(doc.y / px) !== plan.from.y ) {
    ui.notifications.warn("Adversary AI: the token has moved since this suggestion. Ask again.");
    return false;
  }
  await doc.move(plan.path.map(c => ({ x: c.x * px, y: c.y * px })));
  return true;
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
  const move = moveFor(snapshot, result, profile);
  const moved = auto && profile.movement === "auto" && move?.cost ? await walk(token, move) : false;
  const ChatMessageCls = CONFIG.ChatMessage.documentClass;
  await ChatMessageCls.create({ content: cardHTML(token.name, result, move, moved), whisper: ChatMessageCls.getWhisperRecipients("GM").map(u => u.id),
    speaker: ChatMessageCls.getSpeaker({ actor }), flags: { n5e: { aiMove: move?.cost && !moved ? { token: token.uuid, from: move.from, path: move.path } : null } } });
  return result;
}

/** The card's "Move token" button. */
async function onMoveClick(message, button) {
  const plan = message.flags?.n5e?.aiMove;
  if ( !plan || !game.user.isGM ) return;
  button.disabled = true;
  const doc = await fromUuid(plan.token);
  if ( !doc || doc.parent !== canvas.scene || !await walk(doc, plan) ) button.disabled = false;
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

/** Suggest at the start of a turn for adversaries with "Suggest on its turn" on; the card's button. */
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
    const button = html.querySelector?.("[data-n5e-ai-move]");
    if ( button ) button.addEventListener("click", () => void onMoveClick(message, button));
  });
}
