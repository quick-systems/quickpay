import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { discordWebhookUrl } from "@/lib/discord-webhook";
import { assertGuildManager } from "@/lib/guilds";
import { isLocale } from "@/lib/locales";
import { isCurrency } from "@/lib/currencies";
import { openSecret, sealSecret } from "@/lib/stored-secret";

export async function PATCH(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  if (!(await assertGuildManager(id, session.user.id))) return fail("Unknown server", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const data = {};
  if (typeof body?.notifyOnSale === "boolean") data.notifyOnSale = body.notifyOnSale;
  if (typeof body?.webhookUrl === "string") {
    const raw = body.webhookUrl.trim();
    const url = raw ? discordWebhookUrl(raw) : null;
    if (raw && !url) return fail("That is not a Discord webhook URL");
    // Anyone holding a Discord webhook address can post into that channel, so it is stored sealed.
    data.webhookUrl = sealSecret("guildWebhookUrl", id, url);
  }
  if (body?.notifications !== undefined) {
    const n = body.notifications || {};
    data.notifications = {
      paymentSuccess: Boolean(n.paymentSuccess),
      paymentFailed: Boolean(n.paymentFailed),
      checkoutStarted: Boolean(n.checkoutStarted),
      refund: Boolean(n.refund),
      disputes: n.disputes !== false,
    };
  }

  if (body?.locale !== undefined) {
    if (!isLocale(body.locale)) return fail("Unsupported language");
    data.locale = body.locale;
  }
  if (body?.currency !== undefined) {
    const currency = String(body.currency).toUpperCase();
    if (!isCurrency(currency)) return fail("Unsupported currency");
    data.currency = currency;
  }

  if (Object.keys(data).length === 0) return fail("Nothing to update");

  const guild = await prisma.guild.update({
    where: { id },
    data,
    select: { id: true, notifyOnSale: true, webhookUrl: true, notifications: true, locale: true, currency: true },
  });

  return ok({ guild: { ...guild, webhookUrl: openSecret("guildWebhookUrl", guild.id, guild.webhookUrl) } });
}
