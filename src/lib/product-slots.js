import { reserveSlot, slotRefused } from "@/lib/plan-usage";

// Every write that makes a product active (creating one, switching one on, duplicating one) goes through here, for
// website products, Discord products and Discord role subscriptions alike. The seller row is locked first, so two
// requests can never both take the last free slot. Nothing is ever switched off here: a seller already above the
// limit keeps selling everything, only one more active product is refused.

/**
 * Runs `write(tx)` in one transaction after taking `adding` active-product slots for `sellerId`. With nothing to add,
 * or no seller to count against (a server nobody owns yet), the write runs without a slot. Returns { value } with
 * what `write` returned, or { refused } with the Response to send back.
 */
export async function withActiveSlots(db, sellerId, adding, write) {
  if (!sellerId || !(adding > 0)) return { value: await write(db) };
  return db.$transaction(async (tx) => {
    const slot = await reserveSlot(tx, sellerId, "activeProducts", { adding });
    if (!slot.ok) return { refused: slotRefused(slot) };
    return { value: await write(tx) };
  });
}
