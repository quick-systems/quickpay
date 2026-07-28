import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";

export const dynamic = "force-dynamic";

/** Products the bot can offer in a guild. GET /api/bot/products?guild_id=... */
export async function GET(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }

  const guildId = request.nextUrl.searchParams.get("guild_id");
  if (!guildId) return Response.json({ error: true, message: "guild_id required" }, { status: 400 });

  const guild = await prisma.guild.findUnique({
    where: { id: guildId },
    select: {
      owner: { select: { stripeAccountId: true } },
      products: {
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, price: true, currency: true },
      },
    },
  });

  return Response.json({
    error: false,
    // The seller must have connected Stripe before anything can be bought.
    can_sell: Boolean(guild?.owner?.stripeAccountId),
    products: (guild?.products ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      price: Number(p.price),
      currency: p.currency,
    })),
  });
}
