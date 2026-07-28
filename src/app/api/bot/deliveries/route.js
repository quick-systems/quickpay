import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";

export const dynamic = "force-dynamic";

/**
 * Undelivered Discord purchases for the bot to hand out (grant the role, DM the
 * message). Authed by the shared bot secret. GET /api/bot/deliveries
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

  return Response.json({
    error: false,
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
