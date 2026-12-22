import { HOLD_SECONDS } from "@/lib/discounts";
import { availabilityOf, AVAILABILITY_MESSAGES, MAX_CHECKOUT_MINOR, parseQuantity } from "@/lib/button-schedule";
import { holdStock } from "@/lib/product-stock";

// The checkout route's stock, schedule and quantity steps, kept out of the route so it stays one readable flow and
// so they run the same way before any checkout mode (one-time payment or subscription).

// Checkouts one visitor, and one IPv6 network, may start holding stock in per hold window. Holding is free until
// the buyer pays, so one visitor cannot reserve a limited product for everyone else. An IPv4 address is often shared
// (a carrier, an office, a school), so it gets the network allowance.
export const STOCK_HOLD_LIMIT = 5;
export const STOCK_HOLD_NETWORK_LIMIT = 20;

/** The fields the checkout route selects for these steps. */
export const STOCK_FIELDS = Object.freeze({ active: true, stockLimit: true, stockTaken: true, maxQuantity: true, publishAt: true, unpublishAt: true });

/** Null when the product may start a checkout now, otherwise the refusal to answer with (409). */
export function checkoutRefusal(button, now = new Date()) {
  const availability = availabilityOf(button, { now });
  return availability === "available" ? null : { availability, message: AVAILABILITY_MESSAGES[availability] };
}

/** The quantity the buyer asked for, checked against the product and Stripe's largest charge. */
export function checkoutQuantity(value, button, unitMinor) {
  const quantity = parseQuantity(value, button);
  if (quantity.error) return quantity;
  if (unitMinor * quantity.value > MAX_CHECKOUT_MINOR) return { error: "That quantity is more than one checkout can take" };
  return quantity;
}

/**
 * Holds the units for a checkout about to be created. { hold: null } when the product does not track stock,
 * { hold } when the units are held, { soldOut: true } when they are not there, { retryAfter } when this visitor
 * holds too many already. `limits` is { rateLimit, networkKey } from lib/rate-limit.
 */
export async function takeStock(db, button, quantity, client, { rateLimit, networkKey }) {
  if (button.stockLimit === null || button.stockLimit === undefined) return { hold: null };
  const windowMs = HOLD_SECONDS * 1000;
  const network = networkKey(client);
  for (const [key, limit] of [
    ...(network !== client ? [[`stock-hold:${button.id}:${client}`, STOCK_HOLD_LIMIT]] : []),
    [`stock-hold-net:${button.id}:${network}`, STOCK_HOLD_NETWORK_LIMIT],
  ]) {
    const holds = await rateLimit(key, { limit, windowMs });
    if (!holds.ok) return { retryAfter: holds.retryAfter };
  }
  return holdStock(db, button.id, quantity);
}
