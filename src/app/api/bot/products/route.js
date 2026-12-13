import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";
import { guildSellerState } from "@/lib/guilds";
import { codeStock } from "@/lib/product-codes";
import { publicBotTheme } from "@/lib/bot-theme";
import { publicTipSettings, tipSettingsOf } from "@/lib/tip-input";

export const dynamic = "force-dynamic";

export async function GET(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }

  const guildId = request.nextUrl.searchParams.get("guild_id");
  if (!guildId) return Response.json({ error: true, message: "guild_id required" }, { status: 400 });

  const guild = await prisma.guild.findUnique({
    where: { id: guildId },
    select: {
      botTheme: true,
      locale: true,
      owner: { select: { stripeAccountId: true, deletedAt: true, deletionRequestedAt: true } },
      products: {
        where: { active: true },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          description: true,
          price: true,
          currency: true,
          useCodes: true,
          grantRoleId: true,
          roleDurationDays: true,
          tipSettings: true,
        },
      },
    },
  });

  const status = await guildSellerState(guild?.owner ?? null);
  const products = guild?.products ?? [];
  const subscriptions = guild
    ? await prisma.roleSubscriptionProduct.findMany({
        where: { guildId, active: true },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, description: true, monthlyPrice: true, yearlyPrice: true, currency: true },
      })
    : [];
  const stock = await codeStock(products.filter((p) => p.useCodes).map((p) => p.id));

  return Response.json({
    error: false,
    can_sell: status === "ready",
    status,
    theme: publicBotTheme(guild?.botTheme ?? null),
    locale: guild?.locale ?? "en",
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      price: Number(p.price),
      currency: p.currency,
      grants_role: Boolean(p.grantRoleId),
      role_duration_days: p.roleDurationDays,
      stock: p.useCodes ? stock.get(p.id)?.available ?? 0 : null,
      tip: publicTipSettings(tipSettingsOf(p.tipSettings, p.currency)),
    })).concat(subscriptions.map((p) => ({
      id: p.id,
      kind: "subscription",
      name: p.name,
      description: p.description,
      price: Number(p.monthlyPrice),
      yearly_price: p.yearlyPrice == null ? null : Number(p.yearlyPrice),
      currency: p.currency,
      grants_role: true,
      role_duration_days: null,
      stock: null,
    }))),
  });
}
