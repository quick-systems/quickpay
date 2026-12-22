import { subscriptionPeriod, subscriptionPrice } from "@/lib/role-subscriptions";

// Stripe metadata that marks a website subscription, its checkout and its invoices. Role subscriptions use
// "role_subscription" under the same `quickpay` key, so one look at the metadata tells the two apart.
export const WEBSITE_SUBSCRIPTION = "website_subscription";
export const INTERVALS = Object.freeze(["month", "year"]);
export const DEFAULT_GRACE_DAYS = 3;
export const MAX_GRACE_DAYS = 30;
export const MAX_TRIAL_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

// Every event a website subscription sends to the seller's signed webhook endpoint.
export const SUBSCRIPTION_WEBHOOK_EVENTS = Object.freeze([
  "subscription.created",
  "subscription.renewed",
  "subscription.payment_failed",
  "subscription.updated",
  "subscription.canceled",
  "subscription.ended",
]);

// Statuses Stripe still bills. Trials are not revenue yet, so MRR leaves them out.
export const BILLING_STATUSES = Object.freeze(["active", "trialing", "past_due"]);
export const ENDED_STATUSES = Object.freeze(["canceled", "incomplete_expired"]);
const LIVE_STATUSES = new Set(["active", "trialing", "past_due"]);
const MRR_STATUSES = new Set(["active", "past_due"]);

export const NO_CODES = "Discount and referral codes do not apply to subscriptions";
export const RECURRING_WITH_TIP = "A product is either pay what you want or a subscription, not both";

export const isWebsiteSubscriptionMeta = (meta) =>
  Boolean(meta) && (meta.quickpay === WEBSITE_SUBSCRIPTION || meta.kind === WEBSITE_SUBSCRIPTION);

const unixDate = (value) => {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null;
};

export const clampGraceDays = (value) =>
  Number.isInteger(value) ? Math.min(Math.max(value, 0), MAX_GRACE_DAYS) : DEFAULT_GRACE_DAYS;

function dayCount(raw, { max, fallback, label }) {
  if (raw === undefined || raw === null || raw === "") return { value: fallback };
  const days = Number(raw);
  if (!Number.isInteger(days) || days < 0 || days > max) {
    return { error: `${label} must be a whole number of days between 0 and ${max}` };
  }
  return { value: days };
}

// The recurring fields of a website product: `interval` (null sells once, "month" or "year"), `trialDays` (0 to 30)
// and `graceDays` (0 to 30). A subscription has one fixed price, so it cannot also be pay what you want. With
// `partial`, only the fields present in the body change; `current` is the product as stored.
export function parseRecurringInput(body, { tipped = false, partial = false, current = null } = {}) {
  const has = (key) => Object.prototype.hasOwnProperty.call(body ?? {}, key);
  const data = {};
  if (!partial || has("interval")) {
    const raw = body?.interval;
    if (raw === undefined || raw === null || raw === "" || raw === "once") data.interval = null;
    else if (INTERVALS.includes(raw)) data.interval = raw;
    else return { error: "Billing must be once, every month or every year" };
  }
  if (!partial || has("trialDays")) {
    const trial = dayCount(body?.trialDays, { max: MAX_TRIAL_DAYS, fallback: null, label: "The free trial" });
    if (trial.error) return trial;
    data.trialDays = trial.value || null;
  }
  if (!partial || has("graceDays")) {
    const grace = dayCount(body?.graceDays, { max: MAX_GRACE_DAYS, fallback: DEFAULT_GRACE_DAYS, label: "The grace period" });
    if (grace.error) return grace;
    data.graceDays = grace.value;
  }
  const interval = "interval" in data ? data.interval : current?.interval ?? null;
  if (interval && tipped) return { error: RECURRING_WITH_TIP };
  // A one-time product keeps no trial, so switching it back to recurring later starts from what the seller sets then.
  if (!interval && (!partial || "interval" in data)) data.trialDays = null;
  return { data };
}

// The recurring part of a button as the dashboard, the embed and the product page read it.
export function recurringOf(button) {
  if (!button || !INTERVALS.includes(button.interval)) return null;
  const trial = Number(button.trialDays);
  return {
    interval: button.interval,
    trialDays: Number.isInteger(trial) && trial > 0 ? Math.min(trial, MAX_TRIAL_DAYS) : 0,
    graceDays: clampGraceDays(button.graceDays),
  };
}

// When the buyer's access ends, given the subscription as Stripe has it now:
// - active or trialing: to the end of the paid (or trial) period plus the grace period, which covers a renewal Stripe
//   charges late or that fails; a scheduled cancellation ends it exactly at the period end (or cancel_at);
// - past_due: the renewal failed, so access runs from the end of the last paid period for the grace period;
// - anything else (unpaid, paused, incomplete, canceled): no access. Null means "not from Stripe's side".
export function stripeAccessUntil(sub, { graceDays = DEFAULT_GRACE_DAYS } = {}) {
  const { start, end } = subscriptionPeriod(sub);
  const grace = clampGraceDays(graceDays) * DAY_MS;
  if (sub?.status === "active" || sub?.status === "trialing") {
    if (!end) return null;
    const cancelAt = unixDate(sub.cancel_at);
    if (sub.cancel_at_period_end) return end;
    if (cancelAt && cancelAt <= end) return cancelAt;
    return new Date(end.getTime() + grace);
  }
  if (sub?.status === "past_due") {
    const paidThrough = start ?? end;
    return paidThrough ? new Date(paidThrough.getTime() + grace) : null;
  }
  return null;
}

// The access end to store. Without access from Stripe's side, or when the newest paid invoice was refunded or lost in
// a dispute, access ends now, and an end already in the past stays where it was (so it is not pushed forward).
export function nextAccessUntil({ previous = null, fromStripe = null, revoked = false, now = new Date() }) {
  if (fromStripe && !revoked) return fromStripe;
  if (!previous) return null;
  return previous <= now ? previous : now;
}

export const hasAccess = (row, now = new Date()) =>
  Boolean(row?.accessUntil) && new Date(row.accessUntil).getTime() > now.getTime() && !ENDED_STATUSES.includes(row?.status);

// What the seller's backend should trust: whether the buyer has access right now, and until when.
export function accessOf(row, now = new Date()) {
  const active = hasAccess(row, now);
  return { active, until: active ? new Date(row.accessUntil).toISOString() : null };
}

// How a subscription reads in the dashboard: trialing, active, grace (renewal failed, access continues), past_due
// (renewal failed and access ended), canceling, unpaid, incomplete, paused or ended.
export function websiteSubscriptionState(row, now = new Date()) {
  const status = row?.status;
  if (ENDED_STATUSES.includes(status)) return "ended";
  if (status === "past_due") return hasAccess(row, now) ? "grace" : "past_due";
  if (status === "unpaid" || status === "incomplete" || status === "paused") return status;
  if (row?.cancelAtPeriodEnd) return "canceling";
  if (status === "trialing") return "trialing";
  return "active";
}

// The stored fields that follow the Stripe subscription.
export function subscriptionFields(sub) {
  const { end } = subscriptionPeriod(sub);
  const price = subscriptionPrice(sub);
  const customer = sub?.customer && typeof sub.customer === "object" && !sub.customer.deleted ? sub.customer : null;
  const customerId = typeof sub?.customer === "string" ? sub.customer : customer?.id ?? null;
  const email = typeof customer?.email === "string" && customer.email ? customer.email.slice(0, 320) : null;
  return {
    status: typeof sub?.status === "string" && sub.status ? sub.status.slice(0, 32) : "incomplete",
    cancelAtPeriodEnd: Boolean(sub?.cancel_at_period_end || sub?.cancel_at),
    currentPeriodEnd: end,
    trialEnd: unixDate(sub?.trial_end),
    canceledAt: unixDate(sub?.canceled_at),
    endedAt: unixDate(sub?.ended_at),
    ...(price.currency ? { interval: price.interval, amount: price.amount, currency: price.currency } : {}),
    ...(customerId ? { stripeCustomerId: customerId } : {}),
    ...(email ? { customerEmail: email } : {}),
  };
}

const iso = (value) => (value ? new Date(value).toISOString() : null);

const fingerprint = (row) =>
  [row.status, row.cancelAtPeriodEnd ? 1 : 0, Number(row.amount).toFixed(2), row.interval, row.currency].join("|");

// The webhook events one change of a subscription row sends, oldest first. `previous` is the row before the change,
// or null when this change recorded it. Each event carries the key the delivery history deduplicates on, so a replayed
// Stripe event or a second worker never sends it twice. Payments (renewed, payment_failed) and the end of access
// (ended) are sent from their own steps, not from here.
export function lifecycleEvents(previous, next, { eventId = null } = {}) {
  const events = [];
  const id = next.stripeSubscriptionId;
  const live = LIVE_STATUSES.has(next.status);
  if (!previous) {
    if (live) events.push({ event: "subscription.created", key: id });
    return events;
  }
  if (ENDED_STATUSES.includes(previous.status)) return events;
  if (previous.status === "incomplete" && live) {
    events.push({ event: "subscription.created", key: id });
    return events;
  }
  if (ENDED_STATUSES.includes(next.status)) {
    events.push({ event: "subscription.canceled", key: id });
    return events;
  }
  const changes = [];
  if (Boolean(previous.cancelAtPeriodEnd) !== Boolean(next.cancelAtPeriodEnd)) {
    changes.push(next.cancelAtPeriodEnd ? "cancel_scheduled" : "cancel_resumed");
  }
  if (
    Number(previous.amount).toFixed(2) !== Number(next.amount).toFixed(2) ||
    previous.interval !== next.interval ||
    previous.currency !== next.currency
  ) {
    changes.push("price");
  }
  // Past due and back is told by subscription.payment_failed and subscription.renewed; these are not.
  if (previous.status !== next.status && (["unpaid", "paused"].includes(next.status) || previous.status === "paused")) {
    changes.push("status");
  }
  if (changes.length && previous.status !== "incomplete") {
    // The Stripe event that brought the change names it: a replay or a second worker gets the same key, and a later
    // change back and forth gets a new one. Without an event (the reconcile backstop) the row's last write time does.
    const since = eventId ?? (previous.updatedAt ? new Date(previous.updatedAt).getTime() : 0);
    events.push({ event: "subscription.updated", key: `${id}:${fingerprint(previous)}>${fingerprint(next)}:${since}`, extra: { changes } });
  }
  return events;
}

// The body of every subscription.* webhook. `access` is what the seller's backend should act on.
export function subscriptionPayload(row, { manageUrl = null, now = new Date(), extra = {} } = {}) {
  return {
    subscription_id: row.id,
    stripe_subscription_id: row.stripeSubscriptionId,
    website_id: row.websiteId,
    button_id: row.buttonId ?? null,
    product: row.productName,
    customer_email: row.customerEmail ?? null,
    status: row.status,
    state: websiteSubscriptionState(row, now),
    interval: row.interval,
    amount: Number(row.amount),
    currency: row.currency,
    trial_end: iso(row.trialEnd),
    cancel_at_period_end: Boolean(row.cancelAtPeriodEnd),
    current_period_end: iso(row.currentPeriodEnd),
    access: accessOf(row, now),
    manage_url: manageUrl,
    ...extra,
  };
}

export const monthlyValue = (row) => (row.interval === "year" ? Number(row.amount) / 12 : Number(row.amount));

// Monthly recurring revenue by currency: paying subscriptions only (active, or past due while Stripe retries).
export function mrrByCurrency(rows) {
  const totals = new Map();
  for (const row of rows ?? []) {
    if (!MRR_STATUSES.has(row.status)) continue;
    const entry = totals.get(row.currency) ?? { currency: row.currency, amount: 0, count: 0 };
    entry.amount += monthlyValue(row);
    entry.count += 1;
    totals.set(row.currency, entry);
  }
  return [...totals.values()]
    .map((entry) => ({ ...entry, amount: Math.round(entry.amount * 100) / 100 }))
    .sort((a, b) => b.count - a.count || b.amount - a.amount || a.currency.localeCompare(b.currency));
}
