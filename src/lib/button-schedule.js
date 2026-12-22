// When a website product (checkout button) may take a new checkout, how many units a buyer may take, and the seller's
// settings for both. Pure, so the checkout route, the product page, the embed and the dashboard all decide the same way.
//
// Nothing here ever switches a product off: `active` is only changed by the seller. A schedule and stock decide
// whether a new checkout may start right now; checkouts already paid are never touched.

// The most units one checkout can take, whatever the seller sets.
export const MAX_QUANTITY = 100;
// Stock a product can track.
export const MAX_STOCK = 1_000_000;
// Stripe's largest amount for one charge in minor units (999,999.99 in a two decimal currency).
export const MAX_CHECKOUT_MINOR = 99_999_999;
// How far ahead a schedule may be set.
const MAX_SCHEDULE_MS = 5 * 366 * 24 * 60 * 60 * 1000;

export const AVAILABILITY = Object.freeze(["available", "inactive", "not_yet", "ended", "sold_out"]);

const time = (value) => {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
};

/**
 * Whether a product may start a checkout now: "available", or why not. `left` is the stock still free (null when
 * stock is not tracked). The order matters: a product switched off says so before its schedule or stock does.
 */
export function availabilityOf(button, { now = new Date(), left = null } = {}) {
  if (!button || button.active === false) return "inactive";
  const at = time(now);
  const publishAt = time(button.publishAt);
  const unpublishAt = time(button.unpublishAt);
  if (publishAt !== null && at < publishAt) return "not_yet";
  if (unpublishAt !== null && at >= unpublishAt) return "ended";
  if (left !== null && left !== undefined && left <= 0) return "sold_out";
  return "available";
}

/** The message the checkout route answers with when a product cannot start a checkout. */
export const AVAILABILITY_MESSAGES = Object.freeze({
  inactive: "This product is not available",
  not_yet: "This product is not available yet",
  ended: "This product is no longer available",
  sold_out: "This product is sold out",
});

/** The most units one buyer can take of this product in one checkout. */
export function quantityCap(button) {
  if (!button || button.tipSettings) return 1;
  const max = Number(button.maxQuantity);
  return Number.isInteger(max) && max > 1 ? Math.min(max, MAX_QUANTITY) : 1;
}

/** The quantity a buyer asked for, checked against the product. Missing means one. */
export function parseQuantity(value, button) {
  if (value === undefined || value === null || value === "") return { value: 1 };
  const number = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;
  if (!Number.isInteger(number) || number < 1) return { error: "Quantity must be a whole number of at least 1" };
  const cap = quantityCap(button);
  if (number > cap) return { error: cap === 1 ? "This product is sold one at a time" : `You can buy at most ${cap} at a time` };
  return { value: number };
}

const isPresent = (value) => value !== undefined;

function readWhole(value, { min, max, label }) {
  if (value === null || value === "") return { value: null };
  const number = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;
  if (!Number.isInteger(number) || number < min || number > max) return { error: `${label} must be a whole number from ${min} to ${max}` };
  return { value: number };
}

function readDate(value, label, now) {
  if (value === null || value === "") return { value: null };
  if (typeof value !== "string" && !(value instanceof Date)) return { error: `${label} must be a date` };
  const at = time(value);
  if (at === null) return { error: `${label} must be a date` };
  if (at > time(now) + MAX_SCHEDULE_MS) return { error: `${label} can be at most five years ahead` };
  return { value: new Date(at) };
}

const sameTime = (a, b) => time(a) === time(b);

/**
 * Reads the product options a seller sends: active, stockLimit, maxQuantity, publishAt, unpublishAt.
 * `advanced` says whether the plan includes advanced product options (quantity and schedule). Without it a seller
 * can still clear those settings or keep the values they already have, so nothing set on a higher plan stops
 * working after a downgrade; only new values are refused. Returns { data } or { error, feature }.
 */
export function parseButtonOptions(body, { current = {}, advanced = false, now = new Date() } = {}) {
  if (!body || typeof body !== "object") return { error: "Body must be JSON" };
  const data = {};

  if (isPresent(body.active)) {
    if (typeof body.active !== "boolean") return { error: "active must be true or false" };
    data.active = body.active;
  }

  if (isPresent(body.stockLimit)) {
    const stock = readWhole(body.stockLimit, { min: 0, max: MAX_STOCK, label: "Stock" });
    if (stock.error) return stock;
    data.stockLimit = stock.value;
  }

  if (isPresent(body.maxQuantity)) {
    const max = readWhole(body.maxQuantity, { min: 1, max: MAX_QUANTITY, label: "Quantity per order" });
    if (max.error) return max;
    const value = max.value === 1 ? null : max.value;
    if (value !== null && current.tipSettings) return { error: "Pay what you want products are sold one at a time" };
    if (value !== null && !advanced && value !== (current.maxQuantity ?? null)) {
      return { error: "Advanced product options: a quantity per order needs a higher plan", feature: "advancedProducts" };
    }
    data.maxQuantity = value;
  }

  for (const [key, label] of [["publishAt", "Start date"], ["unpublishAt", "End date"]]) {
    if (!isPresent(body[key])) continue;
    const date = readDate(body[key], label, now);
    if (date.error) return date;
    if (date.value !== null && !advanced && !sameTime(date.value, current[key])) {
      return { error: "Advanced product options: scheduling needs a higher plan", feature: "advancedProducts" };
    }
    data[key] = date.value;
  }

  const publishAt = "publishAt" in data ? data.publishAt : current.publishAt ?? null;
  const unpublishAt = "unpublishAt" in data ? data.unpublishAt : current.unpublishAt ?? null;
  if (publishAt && unpublishAt && time(unpublishAt) <= time(publishAt)) return { error: "The end date must be after the start date" };

  if (Object.keys(data).length === 0) return { error: "Nothing to update" };
  return { data };
}

/** The product options as the dashboard reads them. */
export function buttonOptionsOf(button) {
  return {
    active: button.active !== false,
    stockLimit: button.stockLimit ?? null,
    stockTaken: Number(button.stockTaken) || 0,
    maxQuantity: button.maxQuantity ?? null,
    publishAt: button.publishAt ? new Date(button.publishAt).toISOString() : null,
    unpublishAt: button.unpublishAt ? new Date(button.unpublishAt).toISOString() : null,
  };
}
