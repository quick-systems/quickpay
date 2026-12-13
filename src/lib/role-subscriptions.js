import { MIN_CHARGE_MINOR, ZERO_DECIMAL, fromMinorUnits, isCurrency, toMinorUnits } from "@/lib/currencies";
import { roleProblem } from "@/lib/roles";
import { ROLES_NOT_SYNCED } from "@/lib/product-input";

// Stripe metadata that marks a subscription, its checkout and its invoices as a quickpay role subscription.
export const ROLE_SUBSCRIPTION = "role_subscription";
export const SUBSCRIPTION_PRODUCT_PREFIX = "rsp_";
export const INTERVALS = ["month", "year"];

const DAY_MS = 24 * 60 * 60 * 1000;
// Stripe finalizes and charges a renewal up to a few hours after the period ends, so the role outlives the period a little.
export const RENEWAL_BUFFER_MS = 3 * DAY_MS;
export const DEFAULT_GRACE_DAYS = 3;
export const MAX_GRACE_DAYS = 30;

// Statuses that still bill the buyer: they count towards MRR and block a second subscription to the same product.
export const BILLING_STATUSES = ["active", "trialing", "past_due"];
export const ENDED_STATUSES = ["canceled", "incomplete_expired"];
const PAYMENT_PROBLEM = new Set(["past_due", "unpaid", "incomplete"]);

export const isSubscriptionProductId = (value) => typeof value === "string" && value.startsWith(SUBSCRIPTION_PRODUCT_PREFIX);

export const intervalOf = (value) => (value === "year" ? "year" : "month");

const unixDate = (value) => {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null;
};

export function subscriptionPeriod(sub) {
  const item = sub?.items?.data?.[0];
  return {
    start: unixDate(item?.current_period_start ?? sub?.current_period_start),
    end: unixDate(item?.current_period_end ?? sub?.current_period_end),
  };
}

export function subscriptionPrice(sub) {
  const price = sub?.items?.data?.[0]?.price;
  const currency = String(price?.currency ?? sub?.currency ?? "").toUpperCase();
  return {
    interval: intervalOf(price?.recurring?.interval),
    currency,
    amount: currency ? fromMinorUnits(price?.unit_amount ?? 0, currency) : 0,
  };
}

// When the role of the subscription's latest paid invoice should end, given the subscription as Stripe has it now.
export function roleEndFor(sub, { graceDays = DEFAULT_GRACE_DAYS, now = new Date() } = {}) {
  const { start, end } = subscriptionPeriod(sub);
  if (sub?.status === "active" || sub?.status === "trialing") {
    if (!end) return new Date(now.getTime() + RENEWAL_BUFFER_MS);
    const cancelAt = unixDate(sub.cancel_at);
    if (sub.cancel_at_period_end) return end;
    if (cancelAt && cancelAt <= end) return cancelAt;
    return new Date(end.getTime() + RENEWAL_BUFFER_MS);
  }
  if (sub?.status === "past_due") {
    const days = Number.isInteger(graceDays) ? Math.min(Math.max(graceDays, 0), MAX_GRACE_DAYS) : DEFAULT_GRACE_DAYS;
    const until = new Date((start ?? now).getTime() + days * DAY_MS);
    return until > now ? until : now;
  }
  return now;
}

// How a subscription reads to the seller and the buyer.
export function subscriptionState(row) {
  const status = row?.status;
  if (ENDED_STATUSES.includes(status)) return "ended";
  if (status === "unpaid") return "unpaid";
  if (status === "past_due") return "past_due";
  if (status === "incomplete") return "incomplete";
  if (status === "paused") return "paused";
  if (row?.cancelAtPeriodEnd) return "canceling";
  return "active";
}

// Why the bot took a subscription role away, for its DM. Refunds and lost disputes have their own wording.
export const revocationKind = (status) => (PAYMENT_PROBLEM.has(status) ? "payment_failed" : "ended");

export const monthlyValue = (row) => (row.interval === "year" ? Number(row.amount) / 12 : Number(row.amount));

export function mrrByCurrency(rows) {
  const totals = new Map();
  for (const row of rows ?? []) {
    if (!BILLING_STATUSES.includes(row.status)) continue;
    const entry = totals.get(row.currency) ?? { currency: row.currency, amount: 0, count: 0 };
    entry.amount += monthlyValue(row);
    entry.count += 1;
    totals.set(row.currency, entry);
  }
  return [...totals.values()]
    .map((entry) => ({ ...entry, amount: Math.round(entry.amount * 100) / 100 }))
    .sort((a, b) => b.count - a.count || b.amount - a.amount || a.currency.localeCompare(b.currency));
}

export const productPrice = (product, interval) => (intervalOf(interval) === "year" ? product.yearlyPrice : product.monthlyPrice);

// The Stripe price on the seller's account for one product, interval and amount. A new amount gets a new price,
// so subscribers keep what they signed up for.
export function priceLookupKey(product, interval) {
  const currency = String(product.currency).toLowerCase();
  const minor = toMinorUnits(productPrice(product, interval), product.currency);
  return `quickpay_${product.id}_${intervalOf(interval)}_${currency}_${minor}`;
}

export const stripeProductId = (product) => `quickpay_${product.id}`;

const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function parsePrice(value, currency, label) {
  const price = Number(value);
  const wholeUnits = ZERO_DECIMAL.has(currency);
  const floor = fromMinorUnits(MIN_CHARGE_MINOR, currency).toFixed(wholeUnits ? 0 : 2);
  if (!Number.isFinite(price) || toMinorUnits(price, currency) < MIN_CHARGE_MINOR) {
    return { error: `${label} must be at least ${floor} ${currency}` };
  }
  if (wholeUnits && !Number.isInteger(price)) return { error: `${label} in ${currency} must be a whole number` };
  if (price > 100000) return { error: `${label} can be at most 100000` };
  return { value: wholeUnits ? price : Math.round(price * 100) / 100 };
}

export function parseSubscriptionProductInput(body, guild, { partial = false, current = null } = {}) {
  const data = {};
  const has = (key) => !partial || Object.prototype.hasOwnProperty.call(body ?? {}, key);

  if (has("name")) {
    const name = text(body?.name, 80);
    if (!name) return { error: "Give the subscription a name" };
    data.name = name;
  }

  if (has("description")) data.description = text(body?.description, 300) || null;

  if (has("currency")) {
    if (!isCurrency(body?.currency)) return { error: "Pick a supported currency" };
    data.currency = String(body.currency).toUpperCase();
  }

  const currency = data.currency ?? current?.currency ?? "PLN";
  if (has("monthlyPrice") || has("currency")) {
    const parsed = parsePrice(has("monthlyPrice") ? body?.monthlyPrice : current?.monthlyPrice, currency, "Monthly price");
    if (parsed.error) return parsed;
    data.monthlyPrice = parsed.value;
  }

  if (has("yearlyPrice") || has("currency")) {
    const raw = has("yearlyPrice") ? body?.yearlyPrice : current?.yearlyPrice;
    if (raw === undefined || raw === null || raw === "") data.yearlyPrice = null;
    else {
      const parsed = parsePrice(raw, currency, "Yearly price");
      if (parsed.error) return parsed;
      data.yearlyPrice = parsed.value;
    }
  }

  if (has("grantRoleId")) {
    const roleId = text(body?.grantRoleId, 25);
    if (!roleId) return { error: "Pick the role subscribers get" };
    if (!/^\d{5,25}$/.test(roleId)) return { error: "That is not a valid role" };
    if (!Array.isArray(guild?.roles)) return { error: ROLES_NOT_SYNCED };
    const role = guild.roles.find((candidate) => candidate.id === roleId);
    const problem = roleProblem(role, {
      guildId: guild.id,
      botPosition: typeof guild.botRolePosition === "number" ? guild.botRolePosition : undefined,
    });
    if (problem) return { error: problem };
    data.grantRoleId = roleId;
  }

  if (has("graceDays")) {
    const raw = body?.graceDays;
    const days = raw === undefined || raw === null || raw === "" ? DEFAULT_GRACE_DAYS : Number(raw);
    if (!Number.isInteger(days) || days < 0 || days > MAX_GRACE_DAYS) {
      return { error: `Grace period must be a whole number of days between 0 and ${MAX_GRACE_DAYS}` };
    }
    data.graceDays = days;
  }

  if (has("active")) data.active = body?.active !== false;

  return { data };
}

export const SUBSCRIPTION_PRODUCT_SELECT = {
  id: true,
  name: true,
  description: true,
  monthlyPrice: true,
  yearlyPrice: true,
  currency: true,
  grantRoleId: true,
  graceDays: true,
  active: true,
  createdAt: true,
};

export const serialiseSubscriptionProduct = (product) => ({
  ...product,
  monthlyPrice: Number(product.monthlyPrice),
  yearlyPrice: product.yearlyPrice == null ? null : Number(product.yearlyPrice),
  createdAt: product.createdAt instanceof Date ? product.createdAt.toISOString() : product.createdAt,
});
