import { prisma } from "@/lib/prisma";
import { BILLING_STATUSES } from "@/lib/role-subscriptions";

// Stripe cannot move a subscription to another account, so a payout handover leaves these billing the current payee.
export async function subscriptionsStaying(guildId, sellerId, db = prisma) {
  if (!guildId || !sellerId) return [];
  const rows = await db.roleSubscription.findMany({
    where: { guildId, sellerId, status: { in: BILLING_STATUSES } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      productName: true,
      interval: true,
      amount: true,
      currency: true,
      discordUserId: true,
      currentPeriodEnd: true,
      cancelAtPeriodEnd: true,
    },
  });
  return rows.map((row) => ({
    id: row.id,
    product: row.productName,
    interval: row.interval,
    amount: Number(row.amount),
    currency: row.currency,
    discordUserId: row.discordUserId,
    currentPeriodEnd: row.currentPeriodEnd instanceof Date ? row.currentPeriodEnd.toISOString() : row.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: Boolean(row.cancelAtPeriodEnd),
  }));
}

export const subscriptionsStayMessage = (count) =>
  `${count} role subscription${count === 1 ? "" : "s"} in this server ${count === 1 ? "keeps" : "keep"} renewing on the current Stripe account after the handover, because Stripe cannot move subscriptions between accounts. Confirm to continue.`;
