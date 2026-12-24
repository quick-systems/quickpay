import { deliveryStatus } from "@/components/dash/sales/status";
import { ZERO_DECIMAL } from "@/lib/currencies";
import { SALE_EXPORT_SELECT } from "@/lib/sales-csv";
import { planUsage } from "@/lib/plan-usage";
import { siteUrl } from "@/lib/product-pages";
import { PAGE_ORDER, afterCursor, decodeCursor, pageLimit, pageOf, timeParam } from "@/lib/api-pagination";
import { API_RATE_LIMIT, API_RATE_WINDOW_MS, usageDay } from "@/lib/api-keys";
import { keyUsage } from "@/lib/api-key-admin";

// What the public API reads, always for one seller (the key's owner) and never more than the dashboard's sales export
// shows: no Discord ids of buyers, no delivery codes or messages, no secrets. Every list is newest first with a cursor.

const money = (value, currency) => (value == null ? null : Number(Number(value).toFixed(ZERO_DECIMAL.has(currency) ? 0 : 2)));
const iso = (value) => (value ? new Date(value).toISOString() : null);

/** Shared list parameters: limit and starting_after. Returns { value: { limit, cursor } } or { error }. */
export function listParams(search) {
  const limit = pageLimit(search.get("limit"));
  if (limit.error) return { error: limit.error };
  const cursor = decodeCursor(search.get("starting_after"));
  if (cursor.error) return { error: "starting_after is not a cursor from this API" };
  return { value: { limit: limit.value, cursor: cursor.value } };
}

export const page = ({ data, hasMore, nextCursor }, serialize) => ({
  object: "list",
  data: data.map(serialize),
  has_more: hasMore,
  next_cursor: nextCursor,
});

// Sales

export const SALE_API_SELECT = Object.freeze({
  ...SALE_EXPORT_SELECT,
  id: true,
  websiteId: true,
  refundedAmount: true,
  disputeClosedAt: true,
  roleSubscriptionId: true,
});

const SALE_SOURCES = Object.freeze({ website: "WEBSITE", discord: "GUILD" });
export const SALE_STATUSES = Object.freeze(["paid", "refunded", "disputed"]);

/** paid, refunded or disputed (a dispute still open). */
export function saleStatus(sale) {
  if (sale.refundedAt) return "refunded";
  if (sale.disputeId && !sale.disputeClosedAt) return "disputed";
  return "paid";
}

const STATUS_WHERE = Object.freeze({
  refunded: { refundedAt: { not: null } },
  disputed: { refundedAt: null, disputeId: { not: null }, disputeClosedAt: null },
  paid: { refundedAt: null, OR: [{ disputeId: null }, { disputeClosedAt: { not: null } }] },
});

/** A sale as the API shows it: the columns of the sales export, plus its id, website id and status. */
export function serializeSale(sale) {
  return {
    id: sale.id,
    object: "sale",
    created_at: iso(sale.createdAt),
    source: sale.source === "WEBSITE" ? "website" : "discord",
    item: sale.itemName,
    amount: money(sale.amount, sale.currency),
    currency: sale.currency,
    customer_email: sale.customerEmail ?? null,
    channel: sale.source === "WEBSITE" ? sale.website?.domain ?? null : sale.guild?.name ?? null,
    website_id: sale.websiteId ?? null,
    status: saleStatus(sale),
    refunded_at: iso(sale.refundedAt),
    refunded_amount: money(sale.refundedAmount, sale.currency),
    delivery_status: deliveryStatus(sale) ?? null,
    role_expires_at: sale.grantRoleId ? iso(sale.roleExpiresAt) : null,
    role_removed_at: sale.grantRoleId ? iso(sale.roleRemovedAt) : null,
    dispute: sale.disputeOutcome ?? (sale.disputeId ? "open" : null),
    discount_code: sale.discountCode ?? null,
    discount_amount: money(sale.discountAmount, sale.currency),
    subscription_id: sale.roleSubscriptionId ?? null,
  };
}

/** Filters for GET /api/v1/sales, checked. Returns { value: where } or { error }. */
export function saleFilters(search, sellerId) {
  const and = [{ sellerId }];
  const from = timeParam(search.get("created_gte"), "created_gte");
  if (from.error) return { error: from.error };
  const until = timeParam(search.get("created_lt"), "created_lt");
  if (until.error) return { error: until.error };
  if (from.value || until.value) and.push({ createdAt: { ...(from.value ? { gte: from.value } : {}), ...(until.value ? { lt: until.value } : {}) } });
  const source = search.get("source");
  if (source) {
    if (!SALE_SOURCES[source]) return { error: "source must be website or discord" };
    and.push({ source: SALE_SOURCES[source] });
  }
  const website = search.get("website");
  if (website) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(website)) return { error: "website must be a website id" };
    and.push({ websiteId: website });
  }
  const status = search.get("status");
  if (status) {
    if (!SALE_STATUSES.includes(status)) return { error: `status must be one of ${SALE_STATUSES.join(", ")}` };
    and.push(STATUS_WHERE[status]);
  }
  return { value: and };
}

export async function listSales(db, sellerId, search) {
  const params = listParams(search);
  if (params.error) return { error: params.error };
  const filters = saleFilters(search, sellerId);
  if (filters.error) return { error: filters.error };
  const { limit, cursor } = params.value;
  const rows = await db.sale.findMany({
    where: { AND: [...filters.value, afterCursor(cursor)] },
    orderBy: PAGE_ORDER,
    take: limit + 1,
    select: SALE_API_SELECT,
  });
  return { value: page(pageOf(rows, limit), serializeSale) };
}

export async function getSale(db, sellerId, id) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(id))) return null;
  const sale = await db.sale.findFirst({ where: { id: String(id), sellerId }, select: SALE_API_SELECT });
  return sale ? serializeSale(sale) : null;
}

// Products: website products, Discord products and Discord role subscription products, merged in one list.

const pagePath = (button) => (button.pageEnabled && button.pageSlug ? `${siteUrl()}/p/${button.pageSlug}` : null);

export const PRODUCT_TYPES = Object.freeze({
  website: {
    find: (db, where, take) =>
      db.checkoutButton.findMany({
        where: { AND: [{ website: { ownerId: where.sellerId } }, where.active, where.cursor] },
        orderBy: PAGE_ORDER,
        take,
        select: { id: true, websiteId: true, name: true, price: true, currency: true, active: true, description: true, pageEnabled: true, pageSlug: true, tipSettings: true, locale: true, createdAt: true },
      }),
    serialize: (row) => ({
      id: row.id,
      object: "product",
      type: "website",
      created_at: iso(row.createdAt),
      name: row.name,
      description: row.description ?? null,
      active: row.active,
      price: money(row.price, row.currency),
      currency: row.currency,
      pay_what_you_want: Boolean(row.tipSettings),
      website_id: row.websiteId,
      product_page_url: pagePath(row),
      // Null: the product speaks its website's language.
      locale: row.locale ?? null,
    }),
  },
  discord: {
    find: (db, where, take) =>
      db.guildProduct.findMany({
        where: { AND: [{ guild: { ownerId: where.sellerId } }, where.active, where.cursor] },
        orderBy: PAGE_ORDER,
        take,
        select: { id: true, name: true, price: true, currency: true, active: true, description: true, useCodes: true, roleDurationDays: true, tipSettings: true, createdAt: true, guild: { select: { name: true } } },
      }),
    serialize: (row) => ({
      id: row.id,
      object: "product",
      type: "discord",
      created_at: iso(row.createdAt),
      name: row.name,
      description: row.description ?? null,
      active: row.active,
      price: money(row.price, row.currency),
      currency: row.currency,
      pay_what_you_want: Boolean(row.tipSettings),
      server: row.guild?.name ?? null,
      delivers_codes: Boolean(row.useCodes),
      role_duration_days: row.roleDurationDays ?? null,
    }),
  },
  discord_subscription: {
    find: (db, where, take) =>
      db.roleSubscriptionProduct.findMany({
        where: { AND: [{ guild: { ownerId: where.sellerId } }, where.active, where.cursor] },
        orderBy: PAGE_ORDER,
        take,
        select: { id: true, name: true, monthlyPrice: true, yearlyPrice: true, currency: true, active: true, description: true, createdAt: true, guild: { select: { name: true } } },
      }),
    serialize: (row) => ({
      id: row.id,
      object: "product",
      type: "discord_subscription",
      created_at: iso(row.createdAt),
      name: row.name,
      description: row.description ?? null,
      active: row.active,
      monthly_price: money(row.monthlyPrice, row.currency),
      yearly_price: money(row.yearlyPrice, row.currency),
      currency: row.currency,
      server: row.guild?.name ?? null,
    }),
  },
});

export async function listProducts(db, sellerId, search) {
  const params = listParams(search);
  if (params.error) return { error: params.error };
  const type = search.get("type");
  if (type && !PRODUCT_TYPES[type]) return { error: `type must be one of ${Object.keys(PRODUCT_TYPES).join(", ")}` };
  const activeParam = search.get("active");
  if (activeParam && activeParam !== "true" && activeParam !== "false") return { error: "active must be true or false" };
  const { limit, cursor } = params.value;
  const where = { sellerId, active: activeParam ? { active: activeParam === "true" } : {}, cursor: afterCursor(cursor) };
  const types = type ? [type] : Object.keys(PRODUCT_TYPES);
  const lists = await Promise.all(types.map(async (name) => (await PRODUCT_TYPES[name].find(db, where, limit + 1)).map((row) => ({ ...row, _type: name }))));
  return { value: page(pageOf(lists.flat(), limit), (row) => PRODUCT_TYPES[row._type].serialize(row)) };
}

// Subscriptions. Each kind of subscription is one entry here; website subscriptions join as another entry with the
// same shape (find with the seller, filters and take, and serialize), and the list merges them in order.

export const SUBSCRIPTION_STATUS = /^[a-z_]{1,32}$/;

export const SUBSCRIPTION_SOURCES = [
  {
    type: "discord_role",
    find: (db, where, take) =>
      db.roleSubscription.findMany({
        where: { AND: [{ sellerId: where.sellerId }, where.status ? { status: where.status } : {}, where.cursor] },
        orderBy: PAGE_ORDER,
        take,
        select: {
          id: true,
          productId: true,
          productName: true,
          interval: true,
          amount: true,
          currency: true,
          status: true,
          cancelAtPeriodEnd: true,
          currentPeriodEnd: true,
          canceledAt: true,
          endedAt: true,
          customerEmail: true,
          createdAt: true,
        },
      }),
    serialize: (row) => ({
      id: row.id,
      object: "subscription",
      type: "discord_role",
      created_at: iso(row.createdAt),
      product_id: row.productId ?? null,
      product: row.productName,
      interval: row.interval,
      amount: money(row.amount, row.currency),
      currency: row.currency,
      status: row.status,
      cancel_at_period_end: Boolean(row.cancelAtPeriodEnd),
      current_period_end: iso(row.currentPeriodEnd),
      canceled_at: iso(row.canceledAt),
      ended_at: iso(row.endedAt),
      customer_email: row.customerEmail ?? null,
    }),
  },
  {
    type: "website",
    find: (db, where, take) =>
      db.websiteSubscription.findMany({
        where: { AND: [{ sellerId: where.sellerId }, where.status ? { status: where.status } : {}, where.cursor] },
        orderBy: PAGE_ORDER,
        take,
        select: {
          id: true,
          websiteId: true,
          buttonId: true,
          productName: true,
          interval: true,
          amount: true,
          currency: true,
          status: true,
          cancelAtPeriodEnd: true,
          currentPeriodEnd: true,
          accessUntil: true,
          canceledAt: true,
          endedAt: true,
          customerEmail: true,
          createdAt: true,
        },
      }),
    serialize: (row) => ({
      id: row.id,
      object: "subscription",
      type: "website",
      created_at: iso(row.createdAt),
      website_id: row.websiteId,
      product_id: row.buttonId ?? null,
      product: row.productName,
      interval: row.interval,
      amount: money(row.amount, row.currency),
      currency: row.currency,
      status: row.status,
      cancel_at_period_end: Boolean(row.cancelAtPeriodEnd),
      current_period_end: iso(row.currentPeriodEnd),
      access_until: iso(row.accessUntil),
      canceled_at: iso(row.canceledAt),
      ended_at: iso(row.endedAt),
      customer_email: row.customerEmail ?? null,
    }),
  },
];

/** GET /api/v1/subscriptions: every source of subscriptions of the seller, merged newest first. */
export async function listSubscriptions(db, sellerId, search, sources = SUBSCRIPTION_SOURCES) {
  const params = listParams(search);
  if (params.error) return { error: params.error };
  const status = search.get("status");
  if (status && !SUBSCRIPTION_STATUS.test(status)) return { error: "status is not a subscription status" };
  const type = search.get("type");
  const chosen = type ? sources.filter((source) => source.type === type) : sources;
  if (type && !chosen.length) return { error: `type must be one of ${sources.map((source) => source.type).join(", ")}` };
  const { limit, cursor } = params.value;
  const where = { sellerId, status: status || null, cursor: afterCursor(cursor) };
  const lists = await Promise.all(chosen.map(async (source) => (await source.find(db, where, limit + 1)).map((row) => ({ ...row, _source: source }))));
  return { value: page(pageOf(lists.flat(), limit), (row) => row._source.serialize(row)) };
}

// Usage

/** GET /api/v1/usage: the plan's resources and limits, and this key's requests per day. */
export async function usageReport(db, { seller, key, now = new Date() }) {
  const usage = await planUsage(db, seller);
  const requests = await keyUsage(db, { sellerId: seller.id, keyIds: [key.id], now });
  const today = usageDay(now).toISOString().slice(0, 10);
  return {
    object: "usage",
    plan: { id: usage.plan.key ?? usage.plan.id, name: usage.plan.name },
    resources: usage.resources.map((row) => ({ resource: row.key, used: row.used, limit: row.enforced ?? row.limit ?? null })),
    webhook_endpoints_per_website: usage.extras.webhookEndpoints,
    api_keys: { used: usage.extras.apiKeys.used, limit: usage.extras.apiKeys.limit },
    api: {
      rate_limit: { requests: API_RATE_LIMIT, window_seconds: API_RATE_WINDOW_MS / 1000 },
      key_requests_today: requests.days.find((day) => day.date === today)?.requests ?? 0,
      key_requests: requests.days,
    },
  };
}
