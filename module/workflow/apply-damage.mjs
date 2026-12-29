import { castDisciplineOf } from "../rules/cast-discipline.mjs";
import { exceptionsFrom } from "../rules/damage-alteration.mjs";
import { ruleSources } from "../rules/elements.mjs";
import { callHook, callPreHook } from "../hooks.mjs";
import { damageFromMessage, damageApplicationTrace } from "../rules/damage-trace.mjs";
import { emitEffectEvent } from "../automation/effect-services.mjs";
import { chooseReaction } from "./reaction-adapters.mjs";
/**
 * Applying damage and healing to tokens (Foundry side); the rules are in rules/damage.mjs.
 *
 * Apply / Half / ×2 / Heal on a damage card apply to the selected tokens. Interception: select the
 * interceptor and apply to them (the interceptor replaces the target, so their defenses count).
 * One summary card per application lists each target's result, with:
 *   - Undo (restores HP/CP and temp pools),
 *   - a Concentration check button when a target concentrating on a non-Stable jutsu took damage,
 *   - a note when a target falls to 0 (Dying for characters; NPCs that die at 0 are marked Dead).
 * Save results can carry "Apply <condition>" buttons (from the jutsu text) that apply to the roller.
 *
 * Folder conventions (pure rules vs Foundry side, who runs what, ownership): workflow/turn.mjs header.
 */
import { damagePlan, concentrationOnDamage, deathSaveResult } from "../rules/damage.mjs";
import { rollWithSpec } from "../dice/roll.mjs";
import { rollSpec } from "../dice/d20.mjs";
import { esc } from "../view-models/common.mjs";
import { withActorLock } from "./commands.mjs";
import { applyHealing } from "./health.mjs";
import { rule } from "../rules-settings.mjs";
import { coordinateDamage } from "./coordinated-damage.mjs";
import { immuneTargets } from "./action-card.mjs";
import { gmWhisper } from "./npc-privacy.mjs";
import { canModify, ownedRecipients, skippedNotice } from "../automation/authority.mjs";
import { reactionWindowsOn, reactionPromptsOn } from "../rules/reaction-prompts.mjs";

const ChatMessage = () => CONFIG.ChatMessage.documentClass;

/** Actors behind the user's selected (controlled) tokens that the user may change. */
function selectedActors() {
  const { owned, skipped } = ownedRecipients((canvas?.tokens?.controlled ?? []).map(t => t.actor).filter(Boolean), game.user);
  const notice = skippedNotice(skipped);
  if ( notice ) ui.notifications.info(notice);
  return owned;
}

/** Owned recipients of a successful hit: the card's fixed target, else targeted, else controlled tokens. */
async function hitRecipients(message) {
  const fixed = message.getFlag("n5e", "roll")?.targetUuid;
  let actors = fixed ? [await fromUuid(fixed)].filter(Boolean) : [...(game.user.targets ?? [])].map(t => t.actor).filter(Boolean);
  if ( !actors.length ) actors = (canvas?.tokens?.controlled ?? []).map(t => t.actor).filter(Boolean);
  const { owned, skipped } = ownedRecipients(actors, game.user);
  const notice = skippedNotice(skipped);
  if ( notice ) ui.notifications.info(notice);
  return owned;
}

/**
 * "Successful hit" reactions for a creature this user owns (the GM for NPCs). The click is the
 * confirmation that the attack hit; no dialog.
 */
export async function successfulHitReaction(message, actor) {
  if ( message?.getFlag("n5e", "roll")?.kind !== "attack" ) throw new Error("Successful-hit reactions require an attack roll card.");
  if ( !canModify(game.user, actor) ) throw new Error(skippedNotice([actor]));
  void emitEffectEvent(actor, "successfulHit", { id: message.uuid + ":" + actor.uuid }).catch(error => ui.notifications.warn(error.message));
  const choice = await chooseReaction(actor, "successfulHit", { message, attackerUuid: message.getFlag("n5e", "roll").actorUuid });
  if ( choice ) {
    await withActorLock(actor, async () => {
      const plan = await choice.prepare(actor);
      if ( plan.flatReduction || (plan.multiplier !== undefined && plan.multiplier !== 1) ) throw new Error("Damage modifiers must use the damage-roll timing.");
      await plan.validate();
      if ( Object.keys(plan.update ?? {}).length ) await actor.update(plan.update);
      if ( plan.roll ) await plan.roll.toMessage({ speaker: ChatMessage().getSpeaker({ actor }), flavor: plan.label ?? "Successful-hit reaction" });
    });
  }
  return { reaction: choice?.id ?? null };
}

/**
 * Apply damage instances (or healing) to the selected tokens and post a summary.
 * @param {object} data   a damage card's flags.n5e.damage:
 *   instances [{amount, type}]  each rolled part with its type
 *   total                       sum (used for healing)
 *   crit, pierce, genjutsu      passed to the damage pipeline (rules/damage.mjs damagePlan)
 *   ignoreDR                    condition/environment damage (Burned, Bleed, Chilled cards)
 *   targetUuid                  a fixed target (condition damage on that creature; the GM Party
 *                               Overview's quick damage) instead of the selected tokens
 * @param {"full"|"half"|"quarter"|"none"|"double"|"heal"} mode  (CARD2: quarter ¼ and none ×0, King Q-C2)
 */
export async function applyToSelected(data, mode, { coordinated = false, beforePlan } = {}) {
  const fixed = data.targetUuid ? await fromUuid(data.targetUuid) : null;
  const targets = fixed ? (canModify(game.user, fixed) ? [fixed] : []) : selectedActors();
  if ( fixed && !targets.length ) return ui.notifications.info(skippedNotice([fixed]));
  if ( !targets.length ) return ui.notifications.info("Select the tokens to apply this to.");
  const rows = [];
  const undo = [], applications = [];
  for ( const actor of [...new Set(targets)] ) {
    await withActorLock(actor, async () => {
    // Snapshot for Undo: stored on the summary card (flags.n5e.undo) and restored by undoApply().
    const before = { uuid: actor.uuid, hp: actor.system.hp.value, tempHp: actor.system.hp.temp, cp: actor.system.cp.value,
      tempCp: actor.system.cp.temp, deathSaves: { ...actor.system.deathSaves } };
    if ( mode === "heal" ) {
      const plan = await applyHealing(actor, data.total, "hp", { locked: true });
      if ( plan.blocked ) {
        rows.push(`<div><b>${esc(actor.name)}</b>: ${esc(plan.blocked)}</div>`);
        return;
      }
      undo.push(before);
      callHook("n5e.damageApplied", actor, { total: plan.gained, mode, data, dropsToZero: false });
      rows.push(`<div><b>${esc(actor.name)}</b> regains ${plan.gained} HP${plan.revived ? " and is no longer Dying" : ""}.</div>`);
      return;
    }
    const multiplier = { half: 0.5, quarter: 0.25, none: 0, double: 2 }[mode] ?? 1;
    // FIN3 (King Q-F12): a creature immune to the Genjutsu's stimuli takes 0 from it.
    const immuneWhy = immuneToOrigin(data.rollTrace?.originUuid, actor);
    const reaction = !immuneWhy && beforePlan ? await beforePlan(actor) : {};
    const damageOptions = { multiplier, pierce: data.pierce ?? 0, genjutsu: !!data.genjutsu, crit: !!data.crit, ignoreDR: !!data.ignoreDR,
      handling: data.handling ?? null, flatReduction: reaction.flatReduction ?? 0, reactionMultiplier: reaction.multiplier ?? 1,
      dealtPenalty: Number(data.dealtPenalty) || 0, ignoreTraits: !rule("applyResistances"),
      // DMG2: exceptions on this creature's resistances, immunities and vulnerabilities, by the source's keywords.
      exceptions: exceptionsFrom(ruleSources(actor)), keywords: data.keywords ?? [] };
    let plan = damagePlan(actor, immuneWhy ? [] : data.instances, damageOptions);
    if ( plan.requiresDROrder && !immuneWhy ) {
      const revision = actor._stats?.modifiedTime;
      const drOrder = await chooseDROrder(actor, plan.eligibleTypes);
      if ( !drOrder ) return null;
      if ( actor._stats?.modifiedTime !== revision ) throw new Error("Actor changed while choosing DR allocation. Recalculate before applying damage.");
      plan = damagePlan(actor, data.instances, { ...damageOptions, drOrder });
    }
    // HOOK1: a listener can skip this creature.
    if ( !callPreHook("n5e.preApplyDamage", actor, { plan, data, mode }) ) {
      rows.push(`<div><b>${esc(actor.name)}</b>: skipped by a module or macro.</div>`);
      return;
    }
    // TRIG2: beforeDamageTaken triggers (notes, resources) on the creature about to take it.
    if ( plan.total > 0 ) void import("./triggers.mjs").then(m => m.fireTriggers(actor, "beforeDamageTaken", { spec: { damage: plan.total } })).catch(error => console.warn("n5e | triggers", error));
    const update = { ...plan.update, ...reaction.update };
    if ( reaction.validate ) await reaction.validate();
    // ENG1c: a protecting creature's reaction is paid by that creature.
    if ( reaction.reactorUpdate && Object.keys(reaction.reactorUpdate.update ?? {}).length ) await reaction.reactorUpdate.actor.update(reaction.reactorUpdate.update);
    if ( coordinated && !game.users.activeGM?.isSelf ) throw new Error("GM authority changed before damage commit; reconcile the pending request.");
    if ( plan.deathFailures ) update["system.deathSaves.failure"] = Math.min(3, (actor.system.deathSaves?.failure ?? 0) + plan.deathFailures);
    if ( Object.keys(update).length ) await actor.update(update);
    if ( reaction.roll ) await reaction.roll.toMessage({ speaker: ChatMessage().getSpeaker({ actor }), flavor: reaction.label ?? "Reaction" });
    undo.push(before);
    const notes = immuneWhy ? [`immune (${immuneWhy.join(", ")})`] : [];
    const isNPC = ["npc", "hazard", "vehicle"].includes(actor.type);
    if ( plan.instantDeath || (isNPC && rule("npcDieAtZero") && actor.system.diesAtZero && plan.dropsToZero)
      || (rule("deathSaves") && update["system.deathSaves.failure"] === 3) ) {
      await actor.toggleStatusEffect("dead", { active: true, overlay: true });
      notes.push(plan.instantDeath ? "killed outright (damage beyond 0 ≥ max HP)" : "dies");
    } else if ( plan.dropsToZero ) {
      await actor.toggleStatusEffect(rule("deathSaves") && !isNPC ? "dying" : "unconscious", { active: true });
      notes.push(rule("deathSaves") && !isNPC ? "falls to 0 HP: Dying" : "falls to 0 HP: Unconscious");
    } else if ( plan.deathFailures ) notes.push(`${plan.deathFailures} death save failure${plan.deathFailures > 1 ? "s" : ""}`);
    callHook("n5e.damageApplied", actor, { total: plan.total, mode, data, dropsToZero: !!plan.dropsToZero });
    // EFF2 regeneration: damage of a type that stops it is remembered until its next heal.
    try {
      const stops = new Set(ruleSources(actor).flatMap(s => (s.flags?.n5e?.rules ?? []).filter(e => e?.key === "heal" && Array.isArray(e.stoppedBy)).flatMap(e => e.stoppedBy)));
      const hit = (data.instances ?? []).filter(i => i.amount > 0 && stops.has(i.type)).map(i => i.type);
      if ( hit.length ) await actor.update({ "flags.n5e.regenStopped": [...new Set([...(actor.flags?.n5e?.regenStopped ?? []), ...hit])] });
    } catch (error) { console.warn("n5e | regeneration", error); }
    if ( plan.total > 0 ) void emitEffectEvent(actor, "damageTaken", { id: crypto.randomUUID(), damage: plan.total }).catch(error => ui.notifications.warn(error.message));
    // STD4 trigger elements: damage taken, dropping to 0 HP.
    if ( plan.total > 0 ) void import("./triggers.mjs").then(m => m.fireTriggers(actor, "damageTaken", { spec: { kind: "damage", type: "damage" } })).catch(error => ui.notifications.warn(error.message));
    if ( plan.dropsToZero ) void import("./triggers.mjs").then(m => m.fireTriggers(actor, "zeroHP")).catch(error => ui.notifications.warn(error.message));
    const conc = concentrationOnDamage(actor, plan.total);
    const concBtn = conc ? `<button type="button" data-n5e-concheck="${conc.dc}" data-actor="${actor.uuid}"
      data-jutsu='${esc(JSON.stringify(conc.atRisk.map(j => j.id)))}'>Concentration check DC ${conc.dc} (${esc(conc.atRisk.map(j => j.name).join(", "))})</button>` : "";
    const trace = damageApplicationTrace(actor, data, mode, plan, before, reaction);
    // The concentration check this damage calls for, so an action card can offer it (CARD1c).
    if ( conc ) trace.concentration = { dc: conc.dc, jutsu: conc.atRisk.map(j => j.id), names: conc.atRisk.map(j => j.name) };
    applications.push(trace);
    const taken = [plan.health ? `${plan.health} damage${plan.tempHpLost ? ` (${plan.tempHpLost} to temp HP)` : ""}` : "",
      plan.chakra ? `${plan.chakra} Chakra damage${plan.tempCpLost ? ` (${plan.tempCpLost} to temp CP)` : ""}` : ""].filter(Boolean).join(", ") || "no damage";
    rows.push(`<div class="target"><b>${esc(actor.name)}</b> takes ${esc(taken)}${notes.length ? `: <span class="warn">${esc(notes.join("; "))}</span>` : ""}
      ${concBtn}</div>`);
    });
  }
  if ( !rows.length ) return null;
  return ChatMessage().create({
    content: `<div class="n5e-apply-card"><b>${mode === "heal" ? "Healing applied" : `${{ full: "Damage", half: "Half damage", quarter: "Quarter damage", none: "No damage", double: "Double damage" }[mode]} applied`}</b>
      ${data.rollTrace?.sourceUuid ? `<button type="button" class="n5e-source-roll inline-control icon fa-solid fa-dice" data-n5e-source="${esc(data.rollTrace.sourceUuid)}" title="View damage roll" aria-label="View damage roll"></button>` : ""}
      ${rows.join("")}${coordinated ? "" : '<button type="button" class="undo" data-n5e-undo="1"><i class="fa-solid fa-rotate-left"></i> Undo</button>'}</div>`,
    ...(data.sourceVisibility ?? {}),
    // PRESTD1 (rule hideNpcDamage): damage to NPCs no player owns goes to the GM only.
    ...gmWhisper(applications.map(a => globalThis.fromUuidSync?.(a.actorUuid)), "hideNpcDamage"),
    flags: { n5e: { undo: coordinated ? [] : undo, damageApplication: { version: 1, sourceUuid: data.rollTrace?.sourceUuid ?? null, mode, rollTrace: data.rollTrace ?? null, recipients: applications,
      effect: data.effect ?? null } } }
  });
}

/** FIN3: why this creature is immune to the jutsu its damage came from (stimuli, cast as Genjutsu), or null. */
function immuneToOrigin(originUuid, actor) {
  const origin = originUuid ? globalThis.fromUuidSync?.(originUuid) : null;
  return origin ? immuneTargets(origin, [actor.uuid]).get(actor.uuid) ?? null : null;
}

/** Owner chooses directly, or the GM records the damaged creature's choice. */
async function chooseDROrder(actor, types) {
  const health = types.filter(t => t !== "chakra");
  const label = t => CONFIG.N5E?.damageTypes?.[t]?.label ?? (t || "Untyped");
  const order = await foundry.applications.api.DialogV2.prompt({ window: { title: `${actor.name}: allocate DR` },
    content: `<p>The damaged creature chooses which HP damage type DR reduces first; leftovers reduce the next type. Chakra damage receives its own DR budget.</p><p>If you are the GM, record that creature's choice.</p>${health.map((t, index) => `<label>Priority ${index + 1}<select name="dr${index}">${health.map(type => `<option value="${esc(type)}" ${type === t ? "selected" : ""}>${esc(label(type))}</option>`).join("")}</select></label>`).join("")}`,
    ok: { label: "Apply chosen order", callback: (event, button) => health.map((t, index) => button.form.elements[`dr${index}`].value) }, rejectClose: false });
  if ( !order ) return null;
  if ( new Set(order).size !== health.length || order.some(t => !health.includes(t)) ) throw new Error("Choose every HP damage type exactly once; no damage was applied.");
  return [...order, ...types.filter(t => t === "chakra")];
}

/** Restore pools recorded on an apply card. */
async function undoApply(message) {
  for ( const b of message.getFlag("n5e", "undo") ?? [] ) {
    const actor = await fromUuid(b.uuid);
    if ( !actor?.isOwner ) continue;
    await actor.update({ "system.hp.value": b.hp, "system.hp.temp": b.tempHp, "system.cp.value": b.cp, "system.cp.temp": b.tempCp,
      "system.deathSaves.success": b.deathSaves?.success ?? 0, "system.deathSaves.failure": b.deathSaves?.failure ?? 0 });
    if ( b.hp > 0 ) for ( const s of ["dying", "unconscious", "dead"] ) await actor.toggleStatusEffect(s, { active: false });
  }
  ui.notifications.info("Damage undone (HP, CP and temporary pools restored).");
}

/** Concentration check after damage: Con (Chakra Control) vs DC; failure ends the non-Stable jutsu. */
async function concentrationCheck(actor, dc, jutsuIds, event) {
  if ( !actor?.isOwner ) return ui.notifications.warn("Only the owner rolls this check.");
  // STD6d: the check knows it is one, and the disciplines of the jutsu at stake (locked cast discipline,
  // MDISC1), so effects can name them: Chakra Surge's Flow gives advantage for Ninjutsu.
  const discs = new Set(jutsuIds.map(id => actor.items.get(id)).filter(Boolean).map(j => castDisciplineOf(actor, j)));
  const spec = { ...rollSpec(actor, "skill", "cha"), label: "Concentration check",
    facts: ["concentration", ...[...discs].map(d => `concentration:discipline:${d}`)] };
  return rollWithSpec(actor, spec, { event, dc, onResult: async r => {
    if ( r.success ) return;
    const keep = (actor.system.combat?.concentrating ?? []).filter(id => !jutsuIds.includes(id));
    const update = { "system.combat.concentrating": keep };
    for ( const id of jutsuIds ) update[`flags.n5e.concentrationPaid.-=${id}`] = null;
    await actor.update(update);
    const names = jutsuIds.map(id => actor.items.get(id)?.name).filter(Boolean);
    await ChatMessage().create({ speaker: ChatMessage().getSpeaker({ actor }),
      content: `<div class="n5e-roll-card"><b>Concentration lost</b>: ${esc(names.join(", "))} end.</div>` });
  } });
}

/**
 * Death save: >= 10 success; nat 1 two failures; nat 20 back to 1 HP. It opens the roll dialog like
 * any other roll (King Q-R4): no bonuses of its own, but the roller can add modifiers and pick a mode.
 */
export async function rollDeathSave(actor) {
  if ( !actor?.isOwner ) return null;
  const { rollFormula } = await import("../dice/advantaged.mjs");
  const rolled = await rollFormula(actor, "1d20", { title: `${actor.name}: Death save`, kind: "deathSave", type: "deathSave" });
  if ( !rolled ) return null;
  const roll = rolled.roll;
  const natural = roll.dice?.find(die => die.faces === 20)?.results?.find(r => r.active !== false && !r.discarded)?.result ?? roll.total;
  const res = deathSaveResult(actor.system.deathSaves, natural, roll.total - natural);
  const update = { "system.deathSaves.success": res.success, "system.deathSaves.failure": res.failure };
  let note = `${res.success} success / ${res.failure} failure`;
  if ( res.outcome === "revive" ) {
    update["system.hp.value"] = 1;
    note = "Natural 20: back to 1 HP, two failures removed";
  }
  await actor.update(update);
  if ( res.outcome === "revive" ) for ( const s of ["dying", "unconscious", "stabilized"] ) await actor.toggleStatusEffect(s, { active: false });
  if ( res.outcome === "stable" ) {
    await actor.toggleStatusEffect("dying", { active: false });
    await actor.toggleStatusEffect("stabilized", { active: true });
    note = "Three successes: stable (regains 1 HP after 8 hours)";
  }
  if ( res.outcome === "dead" ) {
    await actor.toggleStatusEffect("dead", { active: true, overlay: true });
    note = "Three failures: dead";
  }
  return roll.toMessage({ speaker: ChatMessage().getSpeaker({ actor }),
    flavor: `<div class="n5e-roll-card ${roll.total === 20 ? "crit" : roll.total === 1 ? "fumble" : ""}"><header><b>Death save</b></header>
      <div class="note">${esc(note)}</div></div>` });
}

/** Chat button dispatcher (damage card, apply card, save result, turn card). */
export async function onApplyClick(message, btn, event) {
  if ( btn.dataset.n5eRetarget ) return retargetDamage(message);
  const d = btn.dataset;
  if ( d.n5eHit ) {
    const recipients = await hitRecipients(message);
    if ( !recipients.length ) return ui.notifications.info("Select or target the creature hit by this attack.");
    const results = [];
    for ( const actor of recipients ) {
      try { results.push(await successfulHitReaction(message, actor)); }
      catch (error) { ui.notifications.warn(error.message); }
    }
    return results;
  }
  if ( d.n5eApply ) {
    // A per-target row (RES1) applies to its own creature, like a card with a fixed target.
    const flags = message.getFlag("n5e", "damage") ?? {};
    // The damage card's uuid travels with the application (view-roll button; CARD1 links the summary to its card).
    const data = { ...flags, ...(flags.rollTrace ? { rollTrace: { ...flags.rollTrace, sourceUuid: flags.rollTrace.sourceUuid ?? message.uuid ?? null } } : {}),
      ...(d.target ? { targetUuid: d.target } : {}) };
    if ( rule("coordinatedDamage") && d.n5eApply !== "heal" ) {
      const fixed = data.targetUuid ? await fromUuid(data.targetUuid) : null;
      const recipients = fixed ? ownedRecipients([fixed], game.user) : { owned: selectedActors(), skipped: [] };
      if ( recipients.skipped.length ) ui.notifications.info(skippedNotice(recipients.skipped));
      if ( !recipients.owned.length ) return fixed ? null : ui.notifications.info("Select the tokens to apply this to.");
      try {
        // The active GM keeps one durable receipt per card and target (world setting); an owner
        // applying to their own creature resolves the same reactions locally.
        if ( game.users.activeGM?.isSelf ) return await coordinateDamage(message, data, d.n5eApply, recipients.owned, applyToSelected);
        const results = [];
        for ( const actor of recipients.owned ) results.push(await resolveDamageReaction(message, data, d.n5eApply, actor, applyToSelected));
        return results;
      } catch (error) { ui.notifications.warn(error.message); return null; }
    }
    // REACT1b: in prompt mode an automated reaction used from the Yes list (Deflection, Uncanny Dodge) applies here.
    if ( reactionPromptsOn() && d.n5eApply !== "heal" ) {
      const { cardOfLinked } = await import("./action-card.mjs");
      const card = cardOfLinked(message);
      if ( card?.flags?.n5e?.card?.react ) return applyToSelected(data, d.n5eApply, { beforePlan: actor => promptReactionPlan(card.flags.n5e.card, actor) });
    }
    return applyToSelected(data, d.n5eApply);
  }
  if ( d.n5eUndo ) {
    btn.disabled = true;
    const done = await undoApply(message);
    // Marked on the summary (its author or a GM) so an action card shows it undone (CARD1).
    if ( message.isAuthor || game.user.isGM ) await message.setFlag("n5e", "undone", true);
    return done;
  }
  if ( d.n5eConcheck ) {
    const actor = await fromUuid(d.actor);
    btn.disabled = true;
    return concentrationCheck(actor, Number(d.n5eConcheck), JSON.parse(d.jutsu || "[]"), event);
  }
  if ( d.n5eDeathsave ) return rollDeathSave(await fromUuid(d.n5eDeathsave));
  if ( d.n5eInflict ) {
    const uuid = message.getFlag("n5e", "roll")?.actorUuid;
    const actor = uuid ? await fromUuid(uuid) : null;
    if ( !actor?.isOwner ) return ui.notifications.warn("Only the owner of the creature that failed can apply this.");
    btn.disabled = true;
    // FIN3 (King Q-F12): immune to the jutsu's stimuli: the effect ends on it at once.
    const origin = game.messages.get(message.getFlag("n5e", "roll")?.source ?? "");
    const why = origin ? immuneTargets(origin, [actor.uuid]).get(actor.uuid) : null;
    if ( why ) return ui.notifications.info(`${actor.name} is immune (${why.join(", ")}): the effect ends at once.`);
    let effect;
    if ( d.kind === "state" ) {
      await actor.toggleStatusEffect(d.n5eInflict, { active: true });
      effect = actor.effects.find(e => e.statuses?.has(d.n5eInflict));
    } else effect = await actor.addCondition(d.n5eInflict, Number(d.ranks) || 1);
    // "Repeat the save at the end of each of its turns": remembered on the effect for the turn-end prompt.
    if ( d.resave && effect?.setFlag ) {
      const now = game.combat?.started ? { round: game.combat.round, turn: game.combat.turn } : null;
      await effect.setFlag("n5e", "resave", { ...JSON.parse(d.resave), applied: now });
    }
    return effect;
  }
  return null;
}

/**
 * REACT1b: the damage change from automated reactions a creature used from its Yes list on this card
 * (items with an enabled flags.n5e.reaction recipe). The reaction was spent when it was used; its cost pool
 * and reduction roll are paid here, once per application.
 */
export async function promptReactionPlan(card, actor) {
  const { usedOf } = await import("../rules/reaction-prompts.mjs");
  const { validateReactionRecipe } = await import("../rules/authored-reactions.mjs");
  const out = { flatReduction: 0, multiplier: 1, update: {}, label: "" };
  for ( const use of usedOf(card.react, actor.uuid).filter(u => u.auto) ) {
    const item = actor.items.get(use.itemId);
    if ( !item?.flags?.n5e?.reaction?.enabled ) continue;
    const terms = validateReactionRecipe(item.flags.n5e.reaction);
    if ( terms.ally ) continue;
    let roll = null;
    if ( terms.reduction ) roll = (await (await import("../dice/advantaged.mjs")).rollFormula(actor, terms.reduction, { title: `${actor.name}: ${item.name}`, kind: "dice", type: "dice", cancellable: false })).roll;
    if ( roll && Number.isFinite(roll.total) && roll.total > 0 ) out.flatReduction += roll.total;
    if ( Number.isFinite(terms.multiplier) ) out.multiplier *= terms.multiplier;
    if ( terms.cost && terms.pool ) out.update[`system.resources.${terms.pool}.value`] = Math.max(0, (actor.system.resources?.[terms.pool]?.value ?? 0) - terms.cost);
    out.label = [out.label, item.name].filter(Boolean).join(", ");
    out.roll = roll ?? out.roll;
  }
  return out;
}

/** Damage-roll timing only; nested reaction work is deferred by the user. */
export async function resolveDamageReaction(message, data, mode, actor, apply) {
  data = damageFromMessage(message);
  const selection = mode !== "heal" && rule("coordinatedDamage") && reactionWindowsOn()
    ? await chooseReaction(actor, "beforeDamage", { data, message }) : null;
  const result = await apply({ ...data, targetUuid: actor.uuid }, mode, { coordinated: true,
    beforePlan: current => selection ? selection.prepare(current) : {} });
  if ( !result ) throw new Error("Damage application was cancelled or unconfirmed.");
  return result;
}

async function retargetDamage(message) {
  const candidates = new Map();
  for ( const token of canvas?.tokens?.placeables ?? [] ) if ( token.actor && (game.user.isGM || token.visible) ) candidates.set(token.actor.uuid, token.actor);
  for ( const actor of game.actors?.contents ?? [] ) if ( game.user.isGM || actor.testUserPermission(game.user, "LIMITED") ) candidates.set(actor.uuid, actor);
  if ( !candidates.size ) return ui.notifications.info("No visible recipients are available.");
  const uuid = await foundry.applications.api.DialogV2.prompt({ window: { title: "Retarget rolled damage" },
    content: '<p>Choose who receives this existing roll. This does not reroll damage or undo an earlier application.</p><label>Recipient<select name="recipient">' + [...candidates.values()].map(a => '<option value="' + esc(a.uuid) + '">' + esc(a.name) + '</option>').join('') + '</select></label>',
    ok: { label: "Apply to recipient", callback: (event, button) => button.form.elements.recipient.value }, rejectClose: false });
  if ( !uuid || !candidates.has(uuid) ) return null;
  const actor = candidates.get(uuid);
  if ( !canModify(game.user, actor) ) return ui.notifications.info(skippedNotice([actor]));
  return applyToSelected({ ...damageFromMessage(message), targetUuid: uuid }, "full");
}
