import { availabilityOf, quantityCap } from "@/lib/button-schedule";
import { stockLeft } from "@/lib/product-stock";

/**
 * What the embed and the product page show about a website product: whether it can be bought now and the most
 * units one buyer can pick (never more than the stock still free). Stock is counted only when the product tracks it.
 */
export function publicAvailability(button, now = new Date()) {
  const left = stockLeft(button);
  const availability = availabilityOf(button, { now, left });
  const cap = quantityCap(button);
  return { availability, maxQuantity: left === null ? cap : Math.max(1, Math.min(cap, left)) };
}
