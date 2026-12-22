import { Prisma } from "@prisma/client";

// How each website product sold over the seller's analytics window (analyticsDays of their plan): paid sales, units,
// gross revenue per currency, refunds and the last sale. Every plan sees these; the daily breakdown of one product is
// advanced analytics. Sales are what Stripe's verified webhooks recorded, refunded ones included and counted apart.

const DAY_MS = 24 * 60 * 60 * 1000;

export const windowStart = (days, now = new Date()) => new Date(now.getTime() - days * DAY_MS);

const money = (value) => Math.round(Number(value ?? 0) * 100) / 100;

function addMoney(list, currency, amount) {
  const entry = list.find((item) => item.currency === currency);
  if (entry) entry.amount = money(entry.amount + money(amount));
  else list.push({ currency, amount: money(amount) });
}

/** { [buttonId]: { sales, units, gross: [{ currency, amount }], refunds, refunded: [...], lastSaleAt } } */
export async function productPerformance(db, { sellerId, websiteId, buttonIds, days, now = new Date() }) {
  const out = Object.fromEntries(buttonIds.map((id) => [id, { sales: 0, units: 0, gross: [], refunds: 0, refunded: [], lastSaleAt: null }]));
  if (!buttonIds.length) return out;
  const where = { sellerId, websiteId, source: "WEBSITE", buttonId: { in: buttonIds }, createdAt: { gte: windowStart(days, now) } };
  const [sold, refunds] = await Promise.all([
    db.sale.groupBy({
      by: ["buttonId", "currency"],
      where,
      _count: { _all: true },
      _sum: { amount: true, quantity: true },
      _max: { createdAt: true },
    }),
    db.sale.groupBy({
      by: ["buttonId", "currency"],
      where: { ...where, OR: [{ refundedAt: { not: null } }, { refundedAmount: { gt: 0 } }] },
      _count: { _all: true },
      _sum: { refundedAmount: true },
    }),
  ]);
  for (const row of sold) {
    const entry = out[row.buttonId];
    if (!entry) continue;
    entry.sales += row._count._all;
    entry.units += Number(row._sum.quantity ?? row._count._all);
    addMoney(entry.gross, row.currency, row._sum.amount);
    const last = row._max.createdAt ? new Date(row._max.createdAt) : null;
    if (last && (!entry.lastSaleAt || last > new Date(entry.lastSaleAt))) entry.lastSaleAt = last.toISOString();
  }
  for (const row of refunds) {
    const entry = out[row.buttonId];
    if (!entry) continue;
    entry.refunds += row._count._all;
    addMoney(entry.refunded, row.currency, row._sum.refundedAmount);
  }
  return out;
}

/** One product's sales per day (UTC) over the window: [{ day: "2026-12-01", currency, sales, units, amount }]. */
export async function dailyPerformance(db, { sellerId, buttonId, days, now = new Date() }) {
  const rows = await db.$queryRaw(Prisma.sql`
    SELECT to_char(date_trunc('day', "createdAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day, "currency"::text AS currency,
           count(*)::int AS sales, coalesce(sum("quantity"), 0)::int AS units, coalesce(sum("amount"), 0)::text AS amount
    FROM "quicksystems"."sales"
    WHERE "sellerId" = ${sellerId} AND "buttonId" = ${buttonId} AND "source" = 'WEBSITE' AND "createdAt" >= ${windowStart(days, now)}
    GROUP BY 1, 2
    ORDER BY 1, 2`);
  return rows.map((row) => ({ day: row.day, currency: row.currency, sales: Number(row.sales), units: Number(row.units), amount: money(row.amount) }));
}
