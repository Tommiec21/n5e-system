/**
 * ROLLINFO1 R1 roll inspector (King 2026-12-28). A magnifier on every N5e roll and damage card, and on each action
 * card row, opens this window for those messages. What it shows follows the roll privacy settings (N5e Rules →
 * Roll information): NPC breakdowns, roll edits, DCs and pass/fail, attack results; the GM sees everything.
 */
import { inspectD20, inspectDamage } from "../rules/roll-inspector.mjs";
import { rule } from "../rules-settings.mjs";
import { challengeVisible } from "../rules/parity.mjs";

const G = () => globalThis.game;

const hasPlayerOwner = actor => !!actor && (G().users ?? []).some(u => !u.isGM && actor.testUserPermission?.(u, "OWNER"));
const isNpc = actor => ["npc", "hazard", "vehicle"].includes(actor?.type);

/** What this user may see of a roll made by this actor. */
export function viewFor(actor, user = G().user) {
  if ( user?.isGM ) return { breakdown: true, edits: true, dc: true, ac: true, decisive: !!rule("decisiveMark") };
  const privateNpc = isNpc(actor) && !actor?.isOwner && !hasPlayerOwner(actor);
  return {
    breakdown: !(privateNpc && rule("npcRollBreakdowns") === false),
    edits: rule("rollEditsVisibility") !== "gm",
    dc: challengeVisible(rule("challengeVisibility"), user, hasPlayerOwner(actor)),
    ac: rule("attackRollVisibility") === "all",
    decisive: !!rule("decisiveMark")
  };
}

/** The inspector's section for one message, or null. */
export async function sectionFor(message) {
  const flags = message?.flags?.n5e ?? {};
  if ( flags.roll ) {
    const actor = flags.roll.actorUuid ? await fromUuid(flags.roll.actorUuid) : null;
    const d20 = message.rolls?.[0]?.dice?.[0];
    const faces = (d20?.results ?? []).map(r => ({ value: r.result, kept: r.active !== false && !r.discarded }));
    const after = G().messages.contents.filter(m => m.flags?.n5e?.roll?.rerollOf === message.id)
      .map(m => ({ label: m.flags.n5e.roll.breakdown?.parts?.some(p => /added after the roll/.test(p.label)) ? "Bonus after the roll" : "Will of Fire", total: m.flags.n5e.roll.total }));
    return inspectD20(flags.roll, { faces, view: viewFor(actor), after });
  }
  if ( flags.damage ) {
    const applications = G().messages.contents.filter(m => m.flags?.n5e?.damageApplication?.sourceUuid === message.uuid)
      .flatMap(m => m.flags.n5e.damageApplication.recipients ?? []);
    return inspectDamage(flags.damage, applications);
  }
  return null;
}

/** The magnifier button. */
export function inspectButton(ids, label = "Inspect this roll") {
  return `<button type="button" class="n5e-inspect" data-n5e-inspect="${ids}" aria-label="${label}" data-tooltip="${label}"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i></button>`;
}

/** Add the magnifier to a rendered N5e roll or damage card. */
export function addInspectButton(message, html) {
  const flags = message?.flags?.n5e ?? {};
  if ( !(flags.roll || flags.damage) || html.querySelector("[data-n5e-inspect]") ) return;
  const header = html.querySelector(".n5e-roll-card header") ?? html.querySelector(".n5e-roll-card");
  header?.insertAdjacentHTML("beforeend", inspectButton(message.id));
}

/** Called once (ready): one listener for every magnifier in the chat log and pop-outs. */
export function registerRollInspector() {
  document.addEventListener("click", event => {
    const button = event.target?.closest?.("[data-n5e-inspect]");
    if ( !button ) return;
    event.preventDefault();
    event.stopPropagation();
    void import("./roll-inspector-app.mjs").then(m => m.default.open(button.dataset.n5eInspect));
  }, true);
}
