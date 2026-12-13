import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";
import { ENDED_STATUSES, subscriptionState } from "@/lib/role-subscriptions";

export const dynamic = "force-dynamic";

const RECENTLY_ENDED_MS = 30 * 24 * 60 * 60 * 1000;

// A member's role subscriptions in one server for /subscriptions: the live ones and those that ended in the last 30 days.
export async function GET(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }

  const guildId = request.nextUrl.searchParams.get("guild_id");
  const userId = request.nextUrl.searchParams.get("user_id");
  if (!guildId || !userId) {
    return Response.json({ error: true, message: "guild_id and user_id required" }, { status: 400 });
  }

  const rows = await prisma.roleSubscription.findMany({
    where: {
      guildId,
      discordUserId: userId,
      OR: [{ status: { notIn: ENDED_STATUSES } }, { endedAt: { gte: new Date(Date.now() - RECENTLY_ENDED_MS) } }],
    },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: {
      id: true,
      productName: true,
      interval: true,
      amount: true,
      currency: true,
      status: true,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: true,
      endedAt: true,
      stripeCustomerId: true,
    },
  });

  return Response.json({
    error: false,
    subscriptions: rows.map((row) => ({
      id: row.id,
      product: row.productName,
      interval: row.interval,
      amount: Number(row.amount),
      currency: row.currency,
      state: subscriptionState(row),
      current_period_end: row.currentPeriodEnd ? row.currentPeriodEnd.toISOString() : null,
      ended_at: row.endedAt ? row.endedAt.toISOString() : null,
      manageable: Boolean(row.stripeCustomerId),
    })),
  });
}
