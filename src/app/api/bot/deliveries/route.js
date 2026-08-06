import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";

export const dynamic = "force-dynamic";

/**
 * What the bot has to act on, in a single poll: purchases to hand out (grant
 * the role, DM the message), and checkouts that ended without one, so a buyer's
 * "Almost there" message can be corrected instead of left hanging.
 *
 * Authed by the shared bot secret. GET /api/bot/deliveries
 */
export async function GET(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }

  const sales = await prisma.sale.findMany({
    where: { source: "GUILD", delivered: false, discordUserId: { not: null } },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: {
      id: true,
      guildId: true,
      discordUserId: true,
      grantRoleId: true,
      deliveryMessage: true,
      itemName: true,
    },
  });

  // Canceled and expired checkouts the buyer has not been told about yet.
  const checkouts = await prisma.payLink.findMany({
    where: {
      announced: false,
      status: { in: ["CANCELED", "EXPIRED"] },
      discordUserId: { not: null },
    },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { id: true, discordUserId: true, status: true, productName: true },
  });

  return Response.json({
    error: false,
    checkouts: checkouts.map((c) => ({
      id: c.id,
      discord_user_id: c.discordUserId,
      status: c.status,
      product: c.productName,
    })),
    deliveries: sales.map((s) => ({
      sale_id: s.id,
      guild_id: s.guildId,
      discord_user_id: s.discordUserId,
      grant_role_id: s.grantRoleId,
      delivery_message: s.deliveryMessage,
      product: s.itemName,
    })),
  });
}
