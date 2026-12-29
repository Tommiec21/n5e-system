/**
 * TRADE1: the trade window and the GM-side steps. The trade lives on a chat card the active GM creates; each side's
 * changes go to the GM as owner requests (checked: you can only change your own side), so neither player needs to
 * own the other creature. When both accept, the GM moves the items and ryo (FIN1 transfer path).
 */
import { newTrade, sideOf, cleanOffer, withOffer, withAccept } from "../rules/trade.mjs";
import { registerIntentHandler, submitIntent } from "../automation/owner-intents.mjs";
import { moveItem } from "./transfer.mjs";
import { esc } from "../view-models/common.mjs";

const G = () => globalThis.game;
const PHYSICAL = ["weapon", "armor", "equipment", "consumable", "tool", "loot"];
const ryoOf = actor => Number(actor?.system?.currency?.ryo ?? 0);
const goods = actor => ({ items: actor.items.filter(i => PHYSICAL.includes(i.type)).map(i => ({ id: i.id, qty: Number(i.system?.quantity ?? 1) })), ryo: ryoOf(actor) });

function cardHTML(trade, a, b) {
  const side = (actor, o, ok) => `<div><b>${esc(actor?.name ?? "?")}</b>${ok ? " ✔ accepted" : ""}: ${o.items.map(i => `${esc(actor?.items.get(i.id)?.name ?? "item")} ×${i.qty}`).join(", ") || "nothing"}${o.ryo ? `, ${o.ryo} ryo` : ""}</div>`;
  const status = { open: "Open", done: "Done", cancelled: "Cancelled" }[trade.status];
  return `<div class="n5e-roll-card n5e-trade"><header><b>Trade: ${esc(a?.name)} and ${esc(b?.name)}</b><span class="bonus">${status}</span></header>
    ${side(a, trade.offers.a, trade.accepted.a)}${side(b, trade.offers.b, trade.accepted.b)}
    ${trade.status === "open" ? `<button type="button" data-n5e-trade-open>Open trade</button>` : ""}</div>`;
}

async function rewrite(message, trade) {
  const [a, b] = await Promise.all([fromUuid(trade.a), fromUuid(trade.b)]);
  return message.update({ content: cardHTML(trade, a, b), "flags.n5e.trade": trade });
}

/* ---- GM side (owner requests) ---- */

async function onOpen(actor, data) {
  const target = await fromUuid(data.targetUuid);
  if ( !target || target === actor || target.documentName !== "Actor" ) throw new Error("Choose another creature to trade with.");
  const trade = newTrade(actor.uuid, target.uuid);
  const ChatMessageCls = CONFIG.ChatMessage.documentClass;
  const msg = await ChatMessageCls.create({ content: cardHTML(trade, actor, target), flags: { n5e: { trade } } });
  return { messageId: msg.id };
}

function tradeFor(actor, messageId) {
  const message = G().messages.get(messageId);
  const trade = message?.flags?.n5e?.trade;
  const side = sideOf(trade, actor.uuid);
  if ( !side ) throw new Error("You're not part of this trade.");
  return { message, trade, side };
}

async function onOffer(actor, data) {
  const { message, trade, side } = tradeFor(actor, data.messageId);
  return rewrite(message, withOffer(trade, side, cleanOffer(data.offer, goods(actor))));
}

async function onAccept(actor, data) {
  const { message, trade, side } = tradeFor(actor, data.messageId);
  const { trade: next, ready } = withAccept(trade, side);
  if ( !ready ) return rewrite(message, next);
  const [a, b] = await Promise.all([fromUuid(trade.a), fromUuid(trade.b)]);
  // Re-check both offers against what each side has now, then move everything.
  const offerA = cleanOffer(trade.offers.a, goods(a)), offerB = cleanOffer(trade.offers.b, goods(b));
  for ( const [from, to, offer] of [[a, b, offerA], [b, a, offerB]] ) {
    for ( const o of offer.items ) { const item = from.items.get(o.id); if ( item ) await moveItem(from, item, to, o.qty); }
    if ( offer.ryo ) {
      await from.update({ "system.currency.ryo": ryoOf(from) - offer.ryo });
      await to.update({ "system.currency.ryo": ryoOf(to) + offer.ryo });
    }
  }
  return rewrite(message, { ...next, status: "done" });
}

async function onCancel(actor, data) {
  const { message, trade } = tradeFor(actor, data.messageId);
  return rewrite(message, { ...trade, status: "cancelled" });
}

/* ---- the window ---- */

let TradeWindow = null;
function windowClass() {
  if ( TradeWindow ) return TradeWindow;
  const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
  TradeWindow = class extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = { classes: ["n5e", "n5e-trade-window"], window: { title: "Trade", icon: "fa-solid fa-right-left" }, position: { width: 460, height: "auto" },
      actions: { tradeOffer: this.prototype._offer, tradeAccept: this.prototype._accept, tradeCancel: this.prototype._cancel } };
    static PARTS = { body: { template: "systems/n5e/templates/apps/trade.hbs" } };
    get message() { return G().messages.get(this.options.messageId); }
    get mine() {
      const t = this.message?.flags?.n5e?.trade;
      return [t?.a, t?.b].map(u => globalThis.fromUuidSync?.(u)).find(a => a?.isOwner) ?? null;
    }
    async _prepareContext() {
      const trade = this.message?.flags?.n5e?.trade;
      const me = this.mine;
      const side = sideOf(trade, me?.uuid);
      const other = side ? globalThis.fromUuidSync?.(trade[side === "a" ? "b" : "a"]) : null;
      const offered = new Map((trade?.offers?.[side]?.items ?? []).map(i => [i.id, i.qty]));
      return { open: trade?.status === "open", me: me?.name, other: other?.name, ryo: trade?.offers?.[side]?.ryo ?? 0, purse: ryoOf(me),
        items: me ? me.items.filter(i => PHYSICAL.includes(i.type)).map(i => ({ id: i.id, name: i.name, have: Number(i.system?.quantity ?? 1), qty: offered.get(i.id) ?? 0 })) : [],
        theirs: side ? (trade.offers[side === "a" ? "b" : "a"].items.map(i => `${other?.items.get(i.id)?.name ?? "item"} ×${i.qty}`).join(", ") || "nothing") : "",
        theirRyo: side ? trade.offers[side === "a" ? "b" : "a"].ryo : 0, accepted: trade?.accepted ?? {}, side };
    }
    async _offer() {
      const form = this.element.querySelector("form") ?? this.element;
      const items = [...form.querySelectorAll("[data-item-id]")].map(el => ({ id: el.dataset.itemId, qty: Number(el.value) || 0 })).filter(i => i.qty > 0);
      const ryo = Number(form.querySelector("[name=ryo]")?.value) || 0;
      await submitIntent(this.mine, "tradeOffer", { messageId: this.options.messageId, offer: { items, ryo } }).catch(e => ui.notifications.warn(e.message));
    }
    async _accept() { await submitIntent(this.mine, "tradeAccept", { messageId: this.options.messageId }).catch(e => ui.notifications.warn(e.message)); }
    async _cancel() { await submitIntent(this.mine, "tradeCancel", { messageId: this.options.messageId }).catch(e => ui.notifications.warn(e.message)); }
  };
  return TradeWindow;
}

export function openTradeWindow(messageId) {
  const Cls = windowClass();
  return new Cls({ id: `n5e-trade-${messageId}`, messageId }).render({ force: true });
}

/** Start a trade from a creature you own with another creature. */
export async function startTrade(actor, target) {
  const result = await submitIntent(actor, "tradeOpen", { targetUuid: target.uuid });
  if ( result?.messageId ) openTradeWindow(result.messageId);
  return result;
}

/** Called once (init). */
export function registerTrade() {
  registerIntentHandler("tradeOpen", onOpen);
  registerIntentHandler("tradeOffer", onOffer);
  registerIntentHandler("tradeAccept", onAccept);
  registerIntentHandler("tradeCancel", onCancel);
  Hooks.on("renderChatMessageHTML", (message, html) => {
    html.querySelector("[data-n5e-trade-open]")?.addEventListener("click", () => openTradeWindow(message.id));
  });
  Hooks.on("updateChatMessage", message => {
    if ( !message.flags?.n5e?.trade ) return;
    for ( const app of foundry.applications.instances.values() ) if ( app.options?.messageId === message.id ) app.render();
  });
}
