import { prisma } from "@/lib/prisma";
import { fromMinorUnits } from "@/lib/currencies";
import { PRO_PRICE_MONTHLY } from "@/lib/fees";

const DAY = 24 * 60 * 60 * 1000;
const since = (days) => new Date(Date.now() - days * DAY);

const plainSale = (sale) => ({
  id: sale.id,
  source: sale.source,
  amount: Number(sale.amount),
  currency: sale.currency,
  refundedAt: sale.refundedAt ? sale.refundedAt.toISOString() : null,
  delivered: sale.delivered,
  createdAt: sale.createdAt.toISOString(),
  itemName: sale.itemName,
  customerEmail: sale.customerEmail,
  seller: sale.seller
    ? { id: sale.seller.id, name: sale.seller.name, email: sale.seller.email }
    : null,
});

const plainUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  accountType: user.accountType,
  createdAt: user.createdAt.toISOString(),
});

/** Sums fee and gross per currency over a set of sales rows. */
function totalByCurrency(sales) {
  const byCurrency = new Map();

  for (const sale of sales) {
    const entry = byCurrency.get(sale.currency) ?? { currency: sale.currency, gross: 0, fees: 0, count: 0 };
    entry.gross += Number(sale.amount);
    entry.fees += fromMinorUnits(sale.applicationFeeAmount ?? 0, sale.currency);
    entry.count += 1;
    byCurrency.set(sale.currency, entry);
  }

  return [...byCurrency.values()].sort((a, b) => b.fees - a.fees);
}

export async function getAdminStats() {
  const [sales, users, guilds, websites, products, buttons, codes, recentUsers] =
    await Promise.all([
      prisma.sale.findMany({
        select: {
          id: true,
          source: true,
          amount: true,
          currency: true,
          applicationFeeAmount: true,
          refundedAt: true,
          delivered: true,
          createdAt: true,
          itemName: true,
          customerEmail: true,
          seller: { select: { id: true, name: true, email: true, accountType: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          accountType: true,
          stripeAccountId: true,
          stripeSubscriptionId: true,
          feePercentOverride: true,
          createdAt: true,
        },
      }),
      prisma.guild.count(),
      prisma.website.count(),
      prisma.guildProduct.count(),
      prisma.checkoutButton.count(),
      prisma.discountCode.count(),
      prisma.user.findMany({
        select: { id: true, name: true, email: true, accountType: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

  const live = sales.filter((s) => !s.refundedAt);
  const refunded = sales.filter((s) => s.refundedAt);

  const window = (days) => {
    const from = since(days);
    return totalByCurrency(live.filter((s) => s.createdAt >= from));
  };

  // Per-seller totals, so the top of the list is who actually matters.
  const bySeller = new Map();
  for (const sale of live) {
    const key = sale.seller?.id ?? "unknown";
    const entry = bySeller.get(key) ?? {
      id: key,
      name: sale.seller?.name ?? null,
      email: sale.seller?.email ?? "unknown",
      accountType: sale.seller?.accountType ?? "BASIC",
      count: 0,
      fees: 0,
      byCurrency: new Map(),
    };
    entry.count += 1;
    entry.fees += fromMinorUnits(sale.applicationFeeAmount ?? 0, sale.currency);
    entry.byCurrency.set(
      sale.currency,
      (entry.byCurrency.get(sale.currency) ?? 0) + Number(sale.amount),
    );
    bySeller.set(key, entry);
  }

  const sellers = [...bySeller.values()]
    .map(({ byCurrency, ...seller }) => ({
      ...seller,
      gross: [...byCurrency.entries()].map(([currency, amount]) => ({ currency, amount })),
    }))
    .sort((a, b) => b.count - a.count);

  const proUsers = users.filter((u) => u.accountType === "PRO");
  const connected = users.filter((u) => u.stripeAccountId);

  return {
    generatedAt: new Date().toISOString(),

    /** Platform fee income, per currency, over four windows. */
    fees: {
      allTime: totalByCurrency(live),
      last30: window(30),
      last7: window(7),
      today: window(1),
    },

    subscriptions: {
      proCount: proUsers.length,
      /** Monthly recurring revenue, USD, since Pro is priced in USD. */
      mrr: proUsers.length * PRO_PRICE_MONTHLY,
      pricePerMonth: PRO_PRICE_MONTHLY,
      /** Pro accounts with no Stripe subscription id: comped, or a lost webhook. */
      withoutSubscriptionId: proUsers.filter((u) => !u.stripeSubscriptionId).length,
    },

    sales: {
      total: sales.length,
      live: live.length,
      refunded: refunded.length,
      refundedValue: totalByCurrency(refunded),
      undelivered: live.filter((s) => s.source === "GUILD" && !s.delivered).length,
      bySource: {
        guild: live.filter((s) => s.source === "GUILD").length,
        website: live.filter((s) => s.source === "WEBSITE").length,
      },
      recent: sales.slice(0, 15).map(plainSale),
    },

    users: {
      total: users.length,
      pro: proUsers.length,
      basic: users.length - proUsers.length,
      stripeConnected: connected.length,
      /** Signed up but never connected Stripe, so they cannot sell anything. */
      neverConnected: users.length - connected.length,
      withFeeOverride: users.filter((u) => u.feePercentOverride != null).length,
      new30: users.filter((u) => u.createdAt >= since(30)).length,
      new7: users.filter((u) => u.createdAt >= since(7)).length,
      recent: recentUsers.map(plainUser),
    },

    inventory: {
      guilds,
      websites,
      guildProducts: products,
      checkoutButtons: buttons,
      discountCodes: codes,
    },

    sellers: sellers.slice(0, 20),
  };
}
