import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";
import { isStripeConfigured } from "@/lib/stripe";
import { rateLimit } from "@/lib/rate-limit";
import { portalUrl } from "@/lib/role-subscription-manage";

export const dynamic = "force-dynamic";

const UNKNOWN = "This subscription could not be found.";

// A Stripe customer portal session on the seller's account, only for the member who subscribed.
export async function POST(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }
  if (!isStripeConfigured()) {
    return Response.json({ error: true, message: "Payments are not configured" }, { status: 503 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: true, message: "Body must be JSON" }, { status: 400 });
  }
  const id = typeof body?.subscription_id === "string" ? body.subscription_id : null;
  const userId = typeof body?.discord_user_id === "string" && /^\d{5,25}$/.test(body.discord_user_id) ? body.discord_user_id : null;
  if (!id || !userId) {
    return Response.json({ error: true, message: "subscription_id and discord_user_id required" }, { status: 400 });
  }

  const row = await prisma.roleSubscription.findUnique({
    where: { id },
    select: {
      id: true,
      guildId: true,
      discordUserId: true,
      productName: true,
      stripeAccountId: true,
      stripeCustomerId: true,
    },
  });
  if (!row || row.discordUserId !== userId || !row.stripeCustomerId) {
    return Response.json({ error: true, message: UNKNOWN }, { status: 404 });
  }

  const limited = await rateLimit(`subscription-portal:${userId}`, { limit: 10, windowMs: 60_000 });
  if (!limited.ok) {
    return Response.json({ error: true, message: "You are starting checkouts too quickly. Try again in a minute." }, { status: 429 });
  }

  const guild = await prisma.guild.findUnique({ where: { id: row.guildId }, select: { locale: true } });
  try {
    const url = await portalUrl(row, { locale: guild?.locale ?? "en", returnUrl: `https://discord.com/channels/${row.guildId}` });
    if (!url) return Response.json({ error: true, message: UNKNOWN }, { status: 404 });
    return Response.json({ error: false, url, guild_id: row.guildId, product: row.productName });
  } catch (error) {
    console.error(`portal for role subscription ${row.id} failed:`, error?.code ?? error?.message ?? error);
    return Response.json({ error: true, message: "Could not open the subscription settings." }, { status: 502 });
  }
}
