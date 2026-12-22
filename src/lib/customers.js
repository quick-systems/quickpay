import { ZERO_DECIMAL } from "@/lib/currencies";
import { msg } from "@/lib/i18n";
import { BILLING_STATUSES, ENDED_STATUSES } from "@/lib/role-subscriptions";
import { purchaseWindow, searchNeedle } from "@/lib/customer-filters";

// A seller's customers, worked out from their own sales every time: there is no customer table to drift out of
// step with the payments. A customer is identified by a key:
//   "d:<Discord user id>" for anyone who bought through Discord,
//   "e:<normalized email>" for a website buyer,
// and a sale that carries both an email and a Discord id links them: every other sale with that email belongs to
// the Discord customer too (when one email was used by several Discord accounts, the smallest id wins, so the
// grouping is stable). Pages and links use an opaque id, a hash of the key, so a buyer's email never ends up in
// a URL or an access log.
//
// Everything is aggregated in Postgres with parameters only, scoped to the seller's own rows before grouping, so
// one query serves a page of customers however many sales the seller has, and nothing crosses to another seller.
// Customer data is for running the seller's business: there are no bulk email or marketing features here.

export const NOTE_MAX = 2000;
export const HISTORY_LIMIT = 200;
export const CUSTOMER_ID = /^[0-9a-f]{24}$/;

// Subscriptions still billing: what the list counts as active.
export const ACTIVE_SUBSCRIPTION_STATUSES = BILLING_STATUSES;

export const ERASE_REASONS = Object.freeze({
  role: msg("This customer still has a Discord role from a purchase. quickpay needs their Discord id to remove it, so erase them after the role ends or once the purchase is refunded."),
  subscription: msg("This customer has a subscription that has not ended. Cancel it first: quickpay needs their details to end it and remove what it gives."),
  dispute: msg("This customer has an open dispute. Wait until it closes: answering it needs the payment's details."),
});

export const normalizeEmail = (value) => {
  const text = String(value ?? "").trim().toLowerCase();
  return text || null;
};

/** The key of the customer behind one sale, before linking: its Discord id if it has one, else its email. */
export function saleCustomerKey(sale) {
  const did = String(sale?.discordUserId ?? "").trim();
  if (did) return `d:${did}`;
  const email = normalizeEmail(sale?.customerEmail);
  return email ? `e:${email}` : null;
}

function numberMap(value) {
  const out = [];
  for (const [currency, amount] of Object.entries(value ?? {})) out.push({ currency, amount: Math.round(Number(amount) * 100) / 100 });
  return out.sort((a, b) => b.amount - a.amount || a.currency.localeCompare(b.currency));
}

function toCustomer(row) {
  return {
    id: row.id,
    key: row.key,
    email: row.email ?? null,
    discordUserId: row.did ?? null,
    firstAt: new Date(row.first_at),
    lastAt: new Date(row.last_at),
    orders: Number(row.orders),
    refunds: Number(row.refunds),
    disputes: Number(row.disputes),
    spend: numberMap(row.spend),
    refunded: numberMap(row.refunded).filter((line) => line.amount > 0),
    activeSubscriptions: Number(row.active_subscriptions),
  };
}

/**
 * One page of the seller's customers with the filters applied, and how many match in all. `onlyId` narrows it to
 * one customer (the detail page's totals), `limit` up to the CSV export's maximum.
 */
export async function customerRows(db, sellerId, filters, { limit, offset = 0, onlyId = null } = {}) {
  const needle = searchNeedle(filters);
  const { from, until } = purchaseWindow(filters);
  const fromText = from ? from.toISOString() : null;
  const untilText = until ? until.toISOString() : null;
  const min = filters.min == null ? null : String(filters.min);
  const rows = await db.$queryRaw`
    WITH s AS (
      SELECT "id", "createdAt", "currency"::text AS currency, "amount", "refundedAmount", "refundedAt", "disputeId", "itemName",
             NULLIF(lower(btrim("customerEmail")), '') AS email, NULLIF(btrim("discordUserId"), '') AS did
      FROM "quicksystems"."sales"
      WHERE "sellerId" = ${sellerId}
    ),
    links AS (
      SELECT email, min(did) AS did FROM s WHERE email IS NOT NULL AND did IS NOT NULL GROUP BY email
    ),
    k AS (
      SELECT x.* FROM (
        SELECT s.*,
          CASE WHEN s.did IS NOT NULL THEN 'd:' || s.did WHEN l.did IS NOT NULL THEN 'd:' || l.did WHEN s.email IS NOT NULL THEN 'e:' || s.email END AS key
        FROM s LEFT JOIN links l ON l.email = s.email
      ) x
      WHERE x.key IS NOT NULL
        AND (${onlyId}::text IS NULL OR left(encode(sha256(convert_to(x.key, 'UTF8')), 'hex'), 24) = ${onlyId}::text)
    ),
    c AS (
      SELECT key,
        min("createdAt") AS first_at,
        max("createdAt") AS last_at,
        count(*)::int AS orders,
        count(*) FILTER (WHERE "refundedAt" IS NOT NULL OR COALESCE("refundedAmount", 0) > 0)::int AS refunds,
        count(*) FILTER (WHERE "disputeId" IS NOT NULL)::int AS disputes,
        (array_agg(email ORDER BY "createdAt" DESC) FILTER (WHERE email IS NOT NULL))[1] AS email,
        (array_agg(did ORDER BY "createdAt" DESC) FILTER (WHERE did IS NOT NULL))[1] AS did,
        bool_or(
          ${needle}::text IS NULL
          OR strpos(COALESCE(email, ''), ${needle}::text) > 0
          OR strpos(COALESCE(did, ''), ${needle}::text) > 0
          OR strpos(lower("itemName"), ${needle}::text) > 0
        ) AS matched
      FROM k GROUP BY key
    ),
    m AS (
      SELECT key, currency,
        sum(CASE WHEN "refundedAt" IS NOT NULL THEN 0 ELSE "amount" - LEAST("amount", COALESCE("refundedAmount", 0)) END) AS net,
        sum(CASE WHEN "refundedAt" IS NOT NULL THEN "amount" ELSE LEAST("amount", COALESCE("refundedAmount", 0)) END) AS refunded
      FROM k GROUP BY key, currency
    ),
    money AS (
      SELECT key, jsonb_object_agg(currency, net) AS spend, jsonb_object_agg(currency, refunded) AS refunded FROM m GROUP BY key
    ),
    -- Subscriptions still billing, per customer key. Website subscriptions join here as well once that model
    -- exists: their customers are keyed by email, mapped through links like a website sale.
    subs AS (
      SELECT 'd:' || "discordUserId" AS key, count(*)::int AS active
      FROM "quicksystems"."role_subscriptions"
      WHERE "sellerId" = ${sellerId} AND "status" = ANY(${ACTIVE_SUBSCRIPTION_STATUSES}::text[]) AND "discordUserId" <> ''
      GROUP BY 1
    )
    SELECT left(encode(sha256(convert_to(c.key, 'UTF8')), 'hex'), 24) AS id, c.key, c.first_at, c.last_at, c.orders, c.refunds,
      c.disputes, c.email, c.did, money.spend, money.refunded, COALESCE(subs.active, 0)::int AS active_subscriptions,
      count(*) OVER ()::int AS total
    FROM c
    JOIN money ON money.key = c.key
    LEFT JOIN subs ON subs.key = c.key
    WHERE c.matched
      AND (NOT ${filters.refunded}::boolean OR c.refunds > 0)
      AND (NOT ${filters.subscribed}::boolean OR COALESCE(subs.active, 0) > 0)
      AND (${min}::numeric IS NULL OR COALESCE((money.spend ->> ${filters.currency}::text)::numeric, 0) >= ${min}::numeric)
      AND (${fromText}::timestamp IS NULL OR c.last_at >= ${fromText}::timestamp)
      AND (${untilText}::timestamp IS NULL OR c.last_at < ${untilText}::timestamp)
    ORDER BY
      CASE WHEN ${filters.sort}::text = 'orders' THEN c.orders END DESC NULLS LAST,
      CASE WHEN ${filters.sort}::text = 'spend' THEN COALESCE((money.spend ->> ${filters.currency}::text)::numeric, 0) END DESC NULLS LAST,
      CASE WHEN ${filters.sort}::text = 'refunds' THEN c.refunds END DESC NULLS LAST,
      CASE WHEN ${filters.sort}::text = 'first' THEN c.first_at END DESC NULLS LAST,
      c.last_at DESC,
      c.key ASC
    LIMIT ${limit}::int OFFSET ${offset}::int`;
  return { rows: rows.map(toCustomer), total: rows.length ? Number(rows[0].total) : 0 };
}

/** A page of customers; a page past the end shows the last page. */
export async function listCustomers(db, sellerId, filters, pageSize) {
  let page = filters.page;
  let result = await customerRows(db, sellerId, filters, { limit: pageSize, offset: (page - 1) * pageSize });
  if (result.rows.length === 0 && page > 1) {
    const total = (await customerRows(db, sellerId, filters, { limit: 1, offset: 0 })).total;
    page = Math.max(1, Math.ceil(total / pageSize));
    result = total ? await customerRows(db, sellerId, filters, { limit: pageSize, offset: (page - 1) * pageSize }) : { rows: [], total: 0 };
  }
  return { ...result, page, pages: Math.max(1, Math.ceil(result.total / pageSize)) };
}

/**
 * One customer of the seller by their opaque id: their key, every sale of theirs (newest first), and the emails
 * and Discord ids those sales carry. Null when the id is not one of this seller's customers.
 */
export async function findCustomer(db, sellerId, id) {
  if (!CUSTOMER_ID.test(String(id ?? ""))) return null;
  const rows = await db.$queryRaw`
    WITH s AS (
      SELECT "id", "createdAt", NULLIF(lower(btrim("customerEmail")), '') AS email, NULLIF(btrim("discordUserId"), '') AS did
      FROM "quicksystems"."sales"
      WHERE "sellerId" = ${sellerId}
    ),
    links AS (
      SELECT email, min(did) AS did FROM s WHERE email IS NOT NULL AND did IS NOT NULL GROUP BY email
    ),
    k AS (
      SELECT s.*,
        CASE WHEN s.did IS NOT NULL THEN 'd:' || s.did WHEN l.did IS NOT NULL THEN 'd:' || l.did WHEN s.email IS NOT NULL THEN 'e:' || s.email END AS key
      FROM s LEFT JOIN links l ON l.email = s.email
    )
    SELECT key,
      array_agg("id" ORDER BY "createdAt" DESC, "id" DESC) AS sale_ids,
      COALESCE(array_agg(DISTINCT email) FILTER (WHERE email IS NOT NULL), ARRAY[]::text[]) AS emails,
      COALESCE(array_agg(DISTINCT did) FILTER (WHERE did IS NOT NULL), ARRAY[]::text[]) AS dids
    FROM k
    WHERE key IS NOT NULL AND left(encode(sha256(convert_to(key, 'UTF8')), 'hex'), 24) = ${String(id)}::text
    GROUP BY key`;
  const row = rows[0];
  if (!row) return null;
  return { id: String(id), key: row.key, saleIds: [...row.sale_ids], emails: [...row.emails], discordIds: [...row.dids] };
}

/** Every key a customer has gone by: a note written while they were only an email stays with them once linked. */
export function customerKeys(customer) {
  return [...new Set([customer.key, ...customer.discordIds.map((id) => `d:${id}`), ...customer.emails.map((email) => `e:${email}`)])];
}

const emailMatches = (field, emails) => emails.map((email) => ({ [field]: { equals: email, mode: "insensitive" } }));

/** The seller's role subscriptions that belong to this customer, by Discord id or email. */
export function roleSubscriptionWhere(sellerId, customer) {
  const or = [...emailMatches("customerEmail", customer.emails)];
  if (customer.discordIds.length) or.push({ discordUserId: { in: customer.discordIds } });
  return { sellerId, OR: or.length ? or : [{ id: "__none__" }] };
}

/**
 * The customer's website subscriptions (model WebsiteSubscription: sellerId, customerEmail, status), when this
 * build has that model. Extend this one function when the model lands; until then it answers with none, so the
 * detail page, the data export and the erase checks keep working without it.
 */
export async function websiteSubscriptionsFor(db, sellerId, customer) {
  if (!db?.websiteSubscription?.findMany || customer.emails.length === 0) return [];
  try {
    const rows = await db.websiteSubscription.findMany({ where: { sellerId, OR: emailMatches("customerEmail", customer.emails) }, orderBy: { createdAt: "desc" } });
    return rows.map((row) => ({
      id: row.id,
      name: row.productName ?? row.name ?? row.itemName ?? null,
      status: row.status,
      amount: row.amount == null ? null : Number(row.amount),
      currency: row.currency ?? null,
      interval: row.interval ?? null,
      currentPeriodEnd: row.currentPeriodEnd ?? null,
      createdAt: row.createdAt ?? null,
      email: row.customerEmail ?? null,
    }));
  } catch (error) {
    console.error("could not read website subscriptions:", error?.message || error);
    return [];
  }
}

export const subscriptionEnded = (status) => ENDED_STATUSES.includes(status);

/** Role and website subscriptions of the customer, newest first. */
export async function customerSubscriptions(db, sellerId, customer) {
  const [role, website] = await Promise.all([
    db.roleSubscription.findMany({
      where: roleSubscriptionWhere(sellerId, customer),
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        productName: true,
        status: true,
        amount: true,
        currency: true,
        interval: true,
        cancelAtPeriodEnd: true,
        currentPeriodEnd: true,
        canceledAt: true,
        endedAt: true,
        createdAt: true,
        customerEmail: true,
        discordUserId: true,
        guildId: true,
      },
    }),
    websiteSubscriptionsFor(db, sellerId, customer),
  ]);
  return { role: role.map((row) => ({ ...row, amount: Number(row.amount) })), website };
}

/**
 * Why the customer cannot be erased right now, as ERASE_REASONS keys. Role removal, ending a subscription and
 * answering a dispute all need the buyer's identifiers, so those must finish first.
 */
export async function eraseBlockers(db, sellerId, customer, now = new Date()) {
  const ids = customer.saleIds;
  const [roles, disputes, subscriptions, website] = await Promise.all([
    db.sale.count({
      where: {
        sellerId,
        id: { in: ids },
        grantRoleId: { not: null },
        roleRemovedAt: null,
        refundedAt: null,
        OR: [{ roleExpiresAt: null }, { roleExpiresAt: { gt: now } }],
      },
    }),
    db.sale.count({ where: { sellerId, id: { in: ids }, disputeId: { not: null }, disputeClosedAt: null } }),
    db.roleSubscription.count({ where: { ...roleSubscriptionWhere(sellerId, customer), status: { notIn: ENDED_STATUSES } } }),
    websiteSubscriptionsFor(db, sellerId, customer),
  ]);
  const reasons = [];
  if (roles > 0) reasons.push("role");
  if (subscriptions > 0 || website.some((row) => !subscriptionEnded(row.status))) reasons.push("subscription");
  if (disputes > 0) reasons.push("dispute");
  return reasons;
}

/**
 * Erases the customer's personal data from this seller's records. Sales keep their amounts, currency, dates,
 * product, Stripe payment and dispute ids, so accounting, refunds and disputes still work; the email and Discord
 * id go, and so do supporter names and messages, ended subscriptions' contact fields, stored webhook bodies of
 * those sales and the seller's notes about the customer. Callers check eraseBlockers first.
 */
export async function eraseCustomer(db, sellerId, customer) {
  const ids = customer.saleIds;
  const keys = customerKeys(customer);
  return db.$transaction(async (tx) => {
    const sales = await tx.sale.findMany({ where: { sellerId, id: { in: ids } }, select: { id: true, payLinkId: true } });
    const saleIds = sales.map((sale) => sale.id);
    const payLinkIds = sales.map((sale) => sale.payLinkId).filter(Boolean);
    const erasedSales = await tx.sale.updateMany({ where: { sellerId, id: { in: saleIds } }, data: { customerEmail: null, discordUserId: null } });
    const tips = await tx.tip.updateMany({ where: { sellerId, saleId: { in: saleIds } }, data: { name: null, message: null } });
    const subscriptions = await tx.roleSubscription.updateMany({
      where: { ...roleSubscriptionWhere(sellerId, customer), status: { in: ENDED_STATUSES } },
      data: { customerEmail: null, discordUserId: "" },
    });
    // Ended website subscriptions lose their email too; eraseBlockers refuses while one is still billing.
    const emails = customer.emails ?? [];
    const websiteSubscriptions =
      tx.websiteSubscription?.updateMany && emails.length
        ? await tx.websiteSubscription.updateMany({
            where: { sellerId, OR: emailMatches("customerEmail", emails), status: { in: ENDED_STATUSES } },
            data: { customerEmail: null },
          })
        : { count: 0 };
    // A stored webhook body repeats the buyer's email. Deliveries still on their way keep theirs to finish.
    const deliveries = await tx.webhookDelivery.updateMany({
      where: { sellerId, saleId: { in: saleIds }, status: { in: ["delivered", "failed"] }, payload: { not: null } },
      data: { payload: null },
    });
    if (payLinkIds.length) await tx.payLink.updateMany({ where: { id: { in: payLinkIds }, status: { not: "PENDING" } }, data: { discordUserId: null } });
    const notes = await tx.customerNote.deleteMany({ where: { sellerId, customerKey: { in: keys } } });
    return { sales: erasedSales.count, tips: tips.count, subscriptions: subscriptions.count + websiteSubscriptions.count, deliveries: deliveries.count, notes: notes.count };
  });
}

const iso = (value) => (value ? new Date(value).toISOString() : null);
const money = (value) => (value == null ? null : Number(value));

/**
 * What quickpay holds about this buyer for this seller, for a data subject access request. The seller sends it
 * to the person; it is built on request and not stored.
 */
export async function customerDataExport(db, sellerId, customer, now = new Date()) {
  const [sales, subscriptions, notes] = await Promise.all([
    db.sale.findMany({
      where: { sellerId, id: { in: customer.saleIds } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        createdAt: true,
        source: true,
        itemName: true,
        amount: true,
        currency: true,
        customerEmail: true,
        discordUserId: true,
        delivered: true,
        deliveredAt: true,
        roleExpiresAt: true,
        roleRemovedAt: true,
        refundedAt: true,
        refundedAmount: true,
        discountCode: true,
        discountAmount: true,
        disputedAt: true,
        disputeClosedAt: true,
        disputeOutcome: true,
        website: { select: { name: true, domain: true } },
        guild: { select: { name: true } },
        tip: { select: { name: true, message: true } },
      },
    }),
    customerSubscriptions(db, sellerId, customer),
    db.customerNote.findMany({ where: { sellerId, customerKey: { in: customerKeys(customer) } }, orderBy: { createdAt: "asc" }, select: { body: true, createdAt: true } }),
  ]);
  return {
    generatedAt: now.toISOString(),
    about: "Personal data the seller holds in quickpay about this customer: purchases, subscriptions, supporter messages and the seller's internal notes.",
    identifiers: { emails: customer.emails, discordUserIds: customer.discordIds },
    purchases: sales.map((sale) => ({
      id: sale.id,
      date: iso(sale.createdAt),
      channel: sale.source === "WEBSITE" ? sale.website?.domain || sale.website?.name || "website" : sale.guild?.name || "Discord",
      item: sale.itemName,
      amount: money(sale.amount),
      currency: sale.currency,
      email: sale.customerEmail,
      discordUserId: sale.discordUserId,
      delivered: sale.delivered,
      deliveredAt: iso(sale.deliveredAt),
      roleUntil: iso(sale.roleExpiresAt),
      roleRemovedAt: iso(sale.roleRemovedAt),
      refundedAt: iso(sale.refundedAt),
      refundedAmount: money(sale.refundedAmount),
      discountCode: sale.discountCode,
      discountAmount: money(sale.discountAmount),
      disputedAt: iso(sale.disputedAt),
      disputeClosedAt: iso(sale.disputeClosedAt),
      disputeOutcome: sale.disputeOutcome,
      supporterName: sale.tip?.name ?? null,
      supporterMessage: sale.tip?.message ?? null,
    })),
    subscriptions: [
      ...subscriptions.role.map((sub) => ({
        kind: "discord_role",
        product: sub.productName,
        status: sub.status,
        amount: sub.amount,
        currency: sub.currency,
        interval: sub.interval,
        startedAt: iso(sub.createdAt),
        currentPeriodEnd: iso(sub.currentPeriodEnd),
        canceledAt: iso(sub.canceledAt),
        endedAt: iso(sub.endedAt),
        email: sub.customerEmail,
        discordUserId: sub.discordUserId || null,
      })),
      ...subscriptions.website.map((sub) => ({
        kind: "website",
        product: sub.name,
        status: sub.status,
        amount: sub.amount,
        currency: sub.currency,
        interval: sub.interval,
        startedAt: iso(sub.createdAt),
        currentPeriodEnd: iso(sub.currentPeriodEnd),
        email: sub.email,
      })),
    ],
    notes: notes.map((note) => ({ date: iso(note.createdAt), text: note.body })),
  };
}

/** A note's text as the seller typed it, checked. */
export function noteInput(body) {
  const text = String(body?.body ?? "").replace(/\r\n/g, "\n").trim();
  if (!text) return { error: msg("Write something first") };
  if (text.length > NOTE_MAX) return { error: msg("A note can be at most 2000 characters") };
  return { value: text };
}

const FORMULA_START = /(^|[;,\t\r\n|"'])([\s"']*)([=+\-@\t\r])/g;

function cell(value) {
  const text = (value == null ? "" : String(value)).replace(FORMULA_START, "$1$2'$3");
  return `"${text.replace(/"/g, '""')}"`;
}

export const CUSTOMERS_CSV_HEADER = Object.freeze([
  "email",
  "discord_user_id",
  "first_purchase",
  "last_purchase",
  "orders",
  "spent_after_refunds",
  "refunds",
  "disputes",
  "active_subscriptions",
]);

/** The customer list as CSV, formula-safe for spreadsheets. */
export function customersCsv(rows) {
  const lines = [CUSTOMERS_CSV_HEADER.join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.email,
        row.discordUserId,
        row.firstAt.toISOString(),
        row.lastAt.toISOString(),
        row.orders,
        row.spend.map((line) => `${line.amount.toFixed(ZERO_DECIMAL.has(line.currency) ? 0 : 2)} ${line.currency}`).join("; "),
        row.refunds,
        row.disputes,
        row.activeSubscriptions,
      ]
        .map(cell)
        .join(","),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}
