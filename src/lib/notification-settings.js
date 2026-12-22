import { createHmac } from "node:crypto";

// Settings and message text for seller notifications (src/lib/seller-notifications.js), kept free of the database so
// they can be tested on their own. Everything here is opt-in: a website posts nothing until the seller sets a Discord
// webhook and turns events on, and the new Discord server events (low stock, milestones) start off.
//
// A post never carries a buyer's email, Discord id or name: a product, an amount and an anonymous buyer label only.

/** Events a website can post, all off until turned on. */
export const WEBSITE_EVENTS = Object.freeze(["sale", "refund", "disputeOpened", "disputeClosed", "milestones", "subscriptions"]);

/** Events added to Discord server notifications on top of the existing ones, all off until turned on. */
export const GUILD_EXTRA_EVENTS = Object.freeze(["lowStock", "milestones"]);

export const MILESTONE_SALES_MIN = 5;
export const MILESTONE_SALES_MAX = 1_000_000;
export const DEFAULT_MILESTONE_SALES = 100;
// Revenue steps are whole units of each sale's own currency (every 1000 PLN, every 1000 EUR...).
export const MILESTONE_REVENUE_MIN = 10;
export const MILESTONE_REVENUE_MAX = 100_000_000;
export const LOW_STOCK_MIN = 1;
export const LOW_STOCK_MAX = 10_000;
export const DEFAULT_LOW_STOCK = 5;

const wholeIn = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function readStep(value, { min, max, label }) {
  if (value === null || value === undefined || value === "") return { value: null };
  const number = Number(value);
  if (!wholeIn(number, min, max)) return { error: `${label} must be a whole number from ${min} to ${max}` };
  return { value: number };
}

/** A website's stored settings with every event present (off when missing) and the milestone steps. */
export function websiteNotificationsOf(json) {
  const stored = json && typeof json === "object" && !Array.isArray(json) ? json : {};
  const out = {};
  for (const key of WEBSITE_EVENTS) out[key] = stored[key] === true;
  out.milestoneSales = wholeIn(stored.milestoneSales, MILESTONE_SALES_MIN, MILESTONE_SALES_MAX) ? stored.milestoneSales : DEFAULT_MILESTONE_SALES;
  out.milestoneRevenue = wholeIn(stored.milestoneRevenue, MILESTONE_REVENUE_MIN, MILESTONE_REVENUE_MAX) ? stored.milestoneRevenue : null;
  return out;
}

/** The extra Discord server settings, off when missing, with the low stock threshold and milestone steps. */
export function guildExtrasOf(json) {
  const stored = json && typeof json === "object" && !Array.isArray(json) ? json : {};
  return {
    lowStock: stored.lowStock === true,
    lowStockThreshold: wholeIn(stored.lowStockThreshold, LOW_STOCK_MIN, LOW_STOCK_MAX) ? stored.lowStockThreshold : DEFAULT_LOW_STOCK,
    milestones: stored.milestones === true,
    milestoneSales: wholeIn(stored.milestoneSales, MILESTONE_SALES_MIN, MILESTONE_SALES_MAX) ? stored.milestoneSales : DEFAULT_MILESTONE_SALES,
    milestoneRevenue: wholeIn(stored.milestoneRevenue, MILESTONE_REVENUE_MIN, MILESTONE_REVENUE_MAX) ? stored.milestoneRevenue : null,
  };
}

function stepsInput(body, current) {
  const out = {};
  if (body?.milestoneSales !== undefined) {
    const step = readStep(body.milestoneSales, { min: MILESTONE_SALES_MIN, max: MILESTONE_SALES_MAX, label: "Sales milestones" });
    if (step.error) return { error: step.error };
    out.milestoneSales = step.value ?? DEFAULT_MILESTONE_SALES;
  } else out.milestoneSales = current.milestoneSales;
  if (body?.milestoneRevenue !== undefined) {
    const step = readStep(body.milestoneRevenue, { min: MILESTONE_REVENUE_MIN, max: MILESTONE_REVENUE_MAX, label: "Revenue milestones" });
    if (step.error) return { error: step.error };
    out.milestoneRevenue = step.value;
  } else out.milestoneRevenue = current.milestoneRevenue;
  return { value: out };
}

/** Validates a website's notification settings; keys left out keep their stored value. */
export function websiteNotificationsInput(body, stored = null) {
  const current = websiteNotificationsOf(stored);
  if (body === null || typeof body !== "object" || Array.isArray(body)) return { error: "Choose which events to post" };
  const next = {};
  for (const key of WEBSITE_EVENTS) {
    if (body[key] === undefined) next[key] = current[key];
    else if (typeof body[key] !== "boolean") return { error: "Choose which events to post" };
    else next[key] = body[key];
  }
  const steps = stepsInput(body, current);
  if (steps.error) return { error: steps.error };
  return { value: { ...next, ...steps.value } };
}

/** Validates the extra Discord server settings inside a notifications body; keys left out keep their stored value. */
export function guildExtrasInput(body, stored = null) {
  const current = guildExtrasOf(stored);
  const next = {};
  for (const key of GUILD_EXTRA_EVENTS) {
    if (body?.[key] === undefined) next[key] = current[key];
    else if (typeof body[key] !== "boolean") return { error: "Choose which events to post" };
    else next[key] = body[key];
  }
  if (body?.lowStockThreshold !== undefined) {
    const step = readStep(body.lowStockThreshold, { min: LOW_STOCK_MIN, max: LOW_STOCK_MAX, label: "The low stock threshold" });
    if (step.error) return { error: step.error };
    next.lowStockThreshold = step.value ?? DEFAULT_LOW_STOCK;
  } else next.lowStockThreshold = current.lowStockThreshold;
  const steps = stepsInput(body, current);
  if (steps.error) return { error: steps.error };
  return { value: { ...next, ...steps.value } };
}

/** The events `after` turns on that `before` did not have on: these need the automations feature. */
export const turnedOn = (before, after, keys) => keys.filter((key) => after?.[key] === true && before?.[key] !== true);

/**
 * The milestones a target has reached: the highest whole step of its sales count and, when a revenue step is set,
 * of its revenue in the sale's currency. Each comes with a key that is stored once, so a milestone is posted once
 * even when sales are recorded at the same time or the same event arrives twice.
 */
export function reachedMilestones({ salesCount = 0, salesEvery = null, revenue = 0, revenueEvery = null, currency = null }) {
  const out = [];
  if (salesEvery && salesCount >= salesEvery) {
    const value = Math.floor(salesCount / salesEvery) * salesEvery;
    out.push({ kind: "sales", key: `sales:${value}`, value });
  }
  if (revenueEvery && currency && revenue >= revenueEvery) {
    const value = Math.floor(revenue / revenueEvery) * revenueEvery;
    out.push({ kind: "revenue", key: `revenue:${String(currency).toUpperCase()}:${value}`, value, currency: String(currency).toUpperCase() });
  }
  return out;
}

/**
 * An anonymous label for a buyer, the same for the same buyer of one seller, that cannot be turned back into the
 * email or Discord id it was made from. Keyed with the server's own secret when there is one.
 */
export function buyerLabel(sellerId, identity, secret = "") {
  if (!identity) return "A buyer";
  const digest = createHmac("sha256", `quickpay-buyer-label:${secret}`).update(`${sellerId}\u0000${String(identity).trim().toLowerCase()}`).digest("hex");
  return `Buyer #${digest.slice(0, 6)}`;
}

const money = (amount, currency) => `${Number(amount).toFixed(2)} ${currency}`;

// Product names come from the seller, but a channel post can still ping everyone: mentions and markdown are defused.
export function safeText(value, max = 100) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/@/g, "@​")
    .replace(/[*_~`|>\\]/g, "")
    .trim()
    .slice(0, max) || "Product";
}

/** The embed for each event. Only the product, amounts, an outcome and the anonymous buyer label ever go in. */
export function notificationMessage(event, data = {}) {
  const product = safeText(data.product);
  switch (event) {
    case "sale":
      return {
        title: "New sale",
        description: `**${product}** sold for ${money(data.amount, data.currency)}.${data.buyer ? ` ${data.buyer}.` : ""}`,
        color: "success",
      };
    case "refund":
      return { title: "Refund issued", description: `**${product}** (${money(data.amount, data.currency)}) was refunded.`, color: "info" };
    case "disputeOpened":
      return {
        title: "Payment disputed",
        description: `A buyer disputed **${product}** (${money(data.amount, data.currency)}). Respond to it in your Stripe dashboard.`,
        color: "failure",
      };
    case "disputeClosed":
      return {
        title: data.outcome === "won" ? "Dispute won" : data.outcome === "lost" ? "Dispute lost" : "Dispute closed",
        description: `The dispute over **${product}** (${money(data.amount, data.currency)}) closed${data.outcome ? `: ${safeText(data.outcome, 20)}` : ""}.`,
        color: data.outcome === "lost" ? "failure" : "info",
      };
    case "milestone":
      return data.kind === "revenue"
        ? { title: "Milestone reached", description: `Revenue passed ${money(data.value, data.currency)}.`, color: "success" }
        : { title: "Milestone reached", description: `${data.value} sales so far.`, color: "success" };
    case "lowStock":
      return {
        title: "Running low on codes",
        description: `**${product}** has ${data.left} ${data.left === 1 ? "code" : "codes"} left. Add more before it sells out.`,
        color: "failure",
      };
    case "subscriptionRenewed":
      return { title: "Subscription renewed", description: `**${product}** renewed for ${money(data.amount, data.currency)}.${data.buyer ? ` ${data.buyer}.` : ""}`, color: "success" };
    case "subscriptionFailed":
      return { title: "Renewal failed", description: `A renewal of **${product}** (${money(data.amount, data.currency)}) failed. Stripe retries it.`, color: "failure" };
    default:
      return null;
  }
}

/** Added to the next post after a burst was held back, so nothing is silently lost. */
export const heldBackNote = (count) => (count > 0 ? `${count} more ${count === 1 ? "event" : "events"} came in at the same time and ${count === 1 ? "was" : "were"} not posted one by one. See the dashboard.` : "");
