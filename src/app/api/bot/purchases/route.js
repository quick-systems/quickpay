import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";
import { disputeLost, disputeOpen } from "@/lib/deliveries";

export const dynamic = "force-dynamic";

export async function GET(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }

  const guildId = request.nextUrl.searchParams.get("guild_id");
  const userId = request.nextUrl.searchParams.get("user_id");
  if (!guildId || !userId) {
    return Response.json({ error: true, message: "guild_id and user_id required" }, { status: 400 });
  }

  const sales = await prisma.sale.findMany({
    where: { source: "GUILD", guildId, discordUserId: userId },
    orderBy: { createdAt: "desc" },
    take: 15,
    select: {
      id: true,
      itemName: true,
      amount: true,
      currency: true,
      createdAt: true,
      delivered: true,
      refundedAt: true,
      grantRoleId: true,
      deliveryCode: true,
      deliveryMessage: true,
      roleExpiresAt: true,
      roleRemovedAt: true,
      disputeId: true,
      disputeClosedAt: true,
      disputeOutcome: true,
      roleSubscriptionId: true,
    },
  });

  return Response.json({
    error: false,
    purchases: sales.map((s) => {
      const reversed = Boolean(s.refundedAt) || disputeLost(s);
      const held = disputeOpen(s);
      return {
        id: s.id,
        product: s.itemName,
        amount: Number(s.amount),
        currency: s.currency,
        created_at: s.createdAt.toISOString(),
        delivered: s.delivered,
        refunded: Boolean(s.refundedAt),
        grants_role: Boolean(s.grantRoleId),
        code: reversed || held ? null : s.deliveryCode,
        message: s.delivered && !reversed ? s.deliveryMessage : null,
        role_expires_at: s.roleExpiresAt ? s.roleExpiresAt.toISOString() : null,
        role_removed: Boolean(s.roleRemovedAt),
        dispute_lost: disputeLost(s),
        disputed: disputeOpen(s),
        subscription: Boolean(s.roleSubscriptionId),
      };
    }),
  });
}
