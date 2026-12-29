/**
 * TRADE1 (PF2E2, King 2026-12-29): a trade between two creatures' owners. Pure.
 * State (flags.n5e.trade on the trade's chat card): {a, b (actor uuids), offers: {a: {items: [{id, qty}], ryo}, b},
 * accepted: {a, b}, status: "open" | "done" | "cancelled"}. Changing an offer clears both Accepts; when both have
 * accepted, the exchange runs.
 */
const emptyOffer = () => ({ items: [], ryo: 0 });

export function newTrade(aUuid, bUuid) {
  return { a: aUuid, b: bUuid, offers: { a: emptyOffer(), b: emptyOffer() }, accepted: { a: false, b: false }, status: "open" };
}

/** "a", "b" or null: which side an actor is on. */
export const sideOf = (trade, actorUuid) => (trade?.a === actorUuid ? "a" : trade?.b === actorUuid ? "b" : null);

/** A clean offer checked against what the creature has: [{id, qty}] of its own items, ryo up to its purse. */
export function cleanOffer(offer = {}, { items = [], ryo = 0 } = {}) {
  const have = new Map(items.map(i => [i.id, Math.max(1, Number(i.qty) || 1)]));
  const seen = new Set();
  const list = (Array.isArray(offer.items) ? offer.items : []).filter(o => have.has(o?.id) && !seen.has(o.id) && seen.add(o.id))
    .map(o => ({ id: o.id, qty: Math.min(have.get(o.id), Math.max(1, Math.floor(Number(o.qty) || 1))) }));
  const r = Math.floor(Number(offer.ryo) || 0);
  if ( r < 0 || r > ryo ) throw new Error(`Offer 0 to ${ryo} ryo.`);
  return { items: list, ryo: r };
}

/** A new offer from one side: both Accepts clear. */
export function withOffer(trade, side, offer) {
  if ( trade?.status !== "open" || !["a", "b"].includes(side) ) throw new Error("This trade is closed.");
  return { ...trade, offers: { ...trade.offers, [side]: offer }, accepted: { a: false, b: false } };
}

/** One side accepts. ready: both have, so the exchange runs. */
export function withAccept(trade, side) {
  if ( trade?.status !== "open" || !["a", "b"].includes(side) ) throw new Error("This trade is closed.");
  const next = { ...trade, accepted: { ...trade.accepted, [side]: true } };
  return { trade: next, ready: next.accepted.a && next.accepted.b };
}

export const isEmpty = offer => !offer?.items?.length && !offer?.ryo;
