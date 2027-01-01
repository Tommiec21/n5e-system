/**
 * Adversary AI, Foundry side (docs/ADVERSARY_AI.md). Stage 1: suggestions only. Reads the combat,
 * asks rules/adversary-ai/decide.mjs, and whispers the answer to the GM. It moves and rolls nothing.
 */
import { decide } from "../rules/adversary-ai/decide.mjs";
import { optionFrom } from "../rules/adversary-ai/options.mjs";
import { AI_CHOICES, AI_LABELS, normalizeProfile } from "../rules/adversary-ai/profile.mjs";
import { areaOf } from "../rules/area.mjs";
import { effectiveActivities, unarmedFormula } from "../rules/activity-parse.mjs";
import { castBlockers } from "../rules/cast-checks.mjs";
import { isUnarmedStrike } from "../rules/unarmed.mjs";
import { weaponAttackSpec } from "./attack.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const CANNOT_ACT = ["incapacitated", "stunned", "unconscious", "petrified", "dead"];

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
    incapacitated: CANNOT_ACT.some(s => actor.statuses?.has(s))
  };
}

/** The creature's options, plus the names of things only the GM can judge. */
function optionsOf(actor) {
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

  for ( const item of actor.items.filter(i => ["jutsu", "feat", "feature"].includes(i.type)) ) {
    const s = item.system;
    const jutsu = item.type === "jutsu";
    const activation = s.activation?.type ?? "";
    if ( !jutsu && !["action", "bonus"].includes(activation) ) continue;
    const disc = actor.system.disciplines?.[s.discipline === "buki" ? "tai" : s.discipline] ?? {};
    const numbers = jutsu ? { attack: s.live?.attack ?? disc.attack ?? 0, dc: s.live?.dc ?? disc.dc ?? 10 }
      : { attack: actor.system.disciplines?.tai?.attack ?? 0, dc: actor.system.disciplines?.tai?.dc ?? 10 };
    const option = optionFrom({ activities: effectiveActivities(item), range: s.target?.range ?? {},
      area: areaOf(s, { rank: s.rank }), numbers, resolve });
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

export function snapshotFor(token) {
  const doc = token.document ?? token;
  const units = game.combat.combatants.map(c => c.token).filter(t => t?.actor && t.parent === canvas.scene && (t === doc || !t.hidden)).map(unitFrom);
  const self = units.find(u => u.id === doc.id);
  return { self, units, ...optionsOf(doc.actor) };
}

function cardHTML(name, result) {
  const line = s => `<li><b>${esc(s.name)}</b> → ${esc(s.targetName)}<br><small>${esc(s.reasons.join(" · "))}</small></li>`;
  const section = (title, rows) => rows.length ? `<p><b>${title}</b></p><ol>${rows.map(line).join("")}</ol>` : "";
  const why = result.trace.filter(t => t.passed).map(t => t.label).join(", ") || "No special case applies";
  return `<div class="n5e-roll-card"><b>${esc(name)}: ${esc(result.label)}</b><br><small>${esc(why)}</small>`
    + section("Action", result.actions) + section("Bonus action", result.bonus)
    + (!result.actions.length && !result.bonus.length && result.goal !== "skip" ? "<p>Nothing it can use from here.</p>" : "")
    + (result.manual.length ? `<p><small>Yours to judge: ${esc(result.manual.join(", "))}</small></p>` : "")
    + `<p><small>Suggestion only. Distances ignore walls and terrain.</small></p></div>`;
}

/** Whisper the GM what this adversary would do. */
export async function suggestTurn(actor) {
  if ( !game.user.isGM ) return null;
  const combatant = game.combat?.combatant;
  const token = combatant?.actor === actor ? combatant.token : actor.getActiveTokens?.()[0]?.document;
  if ( !token || !game.combat?.combatants.some(c => c.tokenId === token.id) ) {
    ui.notifications.warn("Adversary AI: put this creature's token into the combat first.");
    return null;
  }
  const result = decide(snapshotFor(token), actor.flags?.n5e?.ai);
  const ChatMessageCls = CONFIG.ChatMessage.documentClass;
  await ChatMessageCls.create({ content: cardHTML(token.name, result), whisper: ChatMessageCls.getWhisperRecipients("GM").map(u => u.id),
    speaker: ChatMessageCls.getSpeaker({ actor }) });
  return result;
}

/** The GM's profile window. */
export async function editProfile(actor) {
  if ( !game.user.isGM ) return null;
  const profile = normalizeProfile(actor.flags?.n5e?.ai);
  const rows = Object.entries(AI_CHOICES).map(([key, choices]) => `<div class="form-group"><label>${AI_LABELS[key]}</label><select name="${key}">`
    + Object.entries(choices).map(([v, label]) => `<option value="${v}" ${profile[key] === v ? "selected" : ""}>${label}</option>`).join("")
    + "</select></div>").join("");
  const content = `${rows}<div class="form-group"><label>Suggest on its turn</label><input type="checkbox" name="auto" ${profile.auto ? "checked" : ""}></div>`;
  const data = await foundry.applications.api.DialogV2.prompt({ window: { title: `${actor.name}: combat profile` }, content, rejectClose: false,
    ok: { label: "Save", callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object } });
  return data ? actor.setFlag("n5e", "ai", normalizeProfile(data)) : null;
}

/** Suggest at the start of a turn for adversaries with "Suggest on its turn" on. */
export function registerAdversaryAI() {
  Hooks.on("updateCombat", (combat, changes) => {
    if ( !("turn" in changes) && !("round" in changes) ) return;
    if ( game.users.activeGM !== game.user || combat !== game.combat || !combat.started ) return;
    const actor = combat.combatant?.actor;
    if ( actor?.type === "npc" && actor.flags?.n5e?.ai?.auto ) {
      void suggestTurn(actor).catch(error => console.error("n5e | adversary AI", error));
    }
  });
}
