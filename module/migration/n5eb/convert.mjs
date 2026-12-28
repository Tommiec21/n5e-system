/**
 * MIG1c (docs/migration/MIG1C_SPEC.md): create the converted characters and NPCs in the N5e world.
 * Characters: the actor (same id, so scene tokens link back up), the 4.0 clan (its setup choices left
 * open: drop the clan on the sheet again to make them), the 4.0 class levelled 1 → the N5eB level with
 * the system's level-up steps (advancement/manager.mjs applyLevel) and the matched subclass at its level.
 * Level-up picks stay open for the player (Level History); ability increases are skipped (the N5eB scores
 * already include them); HP and chakra come from the build and start full. What doesn't translate is
 * recorded on the actor (flags.n5e.n5ebImport) for the Conversion Notes (MIG1d).
 */
import { characterPlan, npcPlan } from "./actors.mjs";

/** Level-up steps the conversion doesn't apply: picks the player makes later, and the informational pools. */
const SKIP_STEPS = new Set(["asi", "jutsu", "bonusJutsu", "swapJutsu", "pools"]);

/**
 * @param {object} bundle   the N5eB export
 * @param {object} api      Foundry work, so this runs in tests:
 *   existing() → Set of actor ids already in the world
 *   createActor(data) → actor document
 *   resolve(uuid) → compendium document (with uuid, toObject())
 *   level: { freshClassData, stepsForLevel, subclassSteps, applyLevel }
 *   assignCharacter?(userId, actorId)
 *   progress?(done, total)
 * @param {object} ctx      { ids (old → new user ids), ours {classes, subclasses, clans: [{name, uuid}]}, map }
 */
export async function convertActors(bundle, api, ctx = {}) {
  const result = { characters: [], npcs: [], skipped: 0, failed: [] };
  const existing = await api.existing();
  const actors = (bundle.actors ?? []).filter(a => { if ( existing.has(a._id) ) { result.skipped++; return false; } return true; });
  let done = 0;
  for ( const source of actors ) {
    try {
      if ( source.type === "character" ) result.characters.push(await convertCharacter(source, api, ctx));
      else result.npcs.push(await convertNpc(source, api, ctx));
    } catch (error) {
      console.error(`n5e | N5eB import: ${source.name}`, error);
      result.failed.push({ key: "actors", name: source.name, error: error.message ?? String(error) });
    }
    api.progress?.(++done, actors.length);
  }
  // Players get their characters back.
  for ( const u of bundle.users ?? [] ) {
    const to = ctx.ids?.[u._id];
    if ( to && u.character && result.characters.some(c => c.id === u.character) ) await api.assignCharacter?.(to, u.character);
  }
  return result;
}

async function convertCharacter(source, api, ctx) {
  const plan = characterPlan(source, ctx);
  const data = structuredClone(plan.data);
  data.flags.n5e.n5ebImport = { id: source._id, collection: "actors", level: plan.level, n5eb: plan.n5eb, missing: [...plan.missing],
    history: plan.history, leftovers: plan.leftovers, pendingChoices: [] };
  const actor = await api.createActor(data);
  const missing = [...plan.missing];
  const pending = [];

  // Clan first, so its features are granted level by level with the class.
  if ( plan.to.clan ) {
    const doc = await api.resolve(plan.to.clan.uuid);
    if ( doc ) {
      const clan = doc.toObject();
      delete clan._id;
      clan.flags ??= {};
      clan.flags.n5e = { ...clan.flags.n5e, clanAppliedLevels: [] };
      delete clan.flags.n5e.clanSetup;
      clan._stats = { ...clan._stats, compendiumSource: doc.uuid };
      await actor.createEmbeddedDocuments("Item", [clan]);
      pending.push(`${doc.name}: clan setup (skills, affinity, branch and choices). Drop the ${doc.name} clan on the sheet again and leave "apply increases" unticked.`);
    } else missing.push("clan");
  }

  if ( plan.to.class ) {
    const doc = await api.resolve(plan.to.class.uuid);
    if ( !doc ) missing.push("class");
    else {
      const subDoc = plan.to.subclass ? await api.resolve(plan.to.subclass.uuid) : null;
      const [created] = await actor.createEmbeddedDocuments("Item", [api.level.freshClassData(doc)]);
      let subclassPlaced = false;
      for ( let level = 1; level <= plan.level; level++ ) {
        const cls = actor.items.get(created.id);
        const subclass = actor.items.find(i => i.type === "subclass");
        let steps = api.level.stepsForLevel({ actor, cls, subclass, level });
        const sel = {};
        const subStep = steps.find(s => s.type === "subclass");
        if ( subStep ) {
          if ( subDoc && (subStep.uuids ?? []).includes(subDoc.uuid) ) {
            sel[subStep.id] = [subDoc.uuid];
            steps = [...steps, ...api.level.subclassSteps(subDoc, level)];
            subclassPlaced = true;
          } else pending.push(`Level ${level}: choose a ${doc.name} subclass (Level History).`);
        }
        const open = steps.filter(s => ["itemChoice", "featChoice", "option", "trait", "masteryChoice"].includes(s.type));
        for ( const s of open ) pending.push(`Level ${level}: ${s.title}`);
        await api.level.applyLevel(actor, cls, level, steps.filter(s => !SKIP_STEPS.has(s.type)), sel);
      }
      if ( plan.to.subclass && !subclassPlaced && !missing.includes("subclass") ) missing.push("subclass");
    }
  }

  // HP and chakra come from the 4.0 build and start full.
  const sys = actor.system ?? {};
  const full = {};
  if ( Number.isFinite(sys.hp?.max) ) full["system.hp.value"] = sys.hp.max;
  if ( Number.isFinite(sys.cp?.max) ) full["system.cp.value"] = sys.cp.max;
  full["flags.n5e.n5ebImport.missing"] = missing;
  full["flags.n5e.n5ebImport.pendingChoices"] = pending;
  await actor.update(full);
  return { id: actor.id ?? source._id, name: source.name, level: plan.level, to: plan.to, missing, pending, leftovers: plan.leftovers, history: plan.history };
}

async function convertNpc(source, api, ctx) {
  const plan = npcPlan(source, ctx);
  const actor = await api.createActor(structuredClone(plan.data));
  return { id: actor.id ?? source._id, name: source.name, level: plan.level, features: plan.features };
}
