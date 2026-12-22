import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { discordWebhookUrl } from "@/lib/discord-webhook";
import { rateLimit } from "@/lib/rate-limit";
import { newOverlayToken, tipSettingsFor } from "@/lib/tips";
import { openSecret, sealSecret } from "@/lib/stored-secret";

const view = (settings) => ({
  alertToken: settings.alertToken,
  announceWebhookUrl: openSecret("tipAnnounceWebhookUrl", settings.userId, settings.announceWebhookUrl),
});

async function liveSeller(session) {
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, deletedAt: true, deletionRequestedAt: true } });
  return user && !user.deletedAt && !user.deletionRequestedAt ? user : null;
}

export async function PATCH(request) {
  const user = await liveSeller(await getSession());
  if (!user) return fail("Not signed in", 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  if (typeof body?.announceWebhookUrl !== "string" && body?.announceWebhookUrl !== null) return fail("Nothing to update");

  const raw = (body.announceWebhookUrl ?? "").trim();
  const url = raw ? discordWebhookUrl(raw) : null;
  if (raw && !url) return fail("That is not a Discord webhook URL");

  await tipSettingsFor(user.id);
  const settings = await prisma.tipSettings.update({ where: { userId: user.id }, data: { announceWebhookUrl: sealSecret("tipAnnounceWebhookUrl", user.id, url) } });
  return ok({ settings: view(settings) });
}

// action "regenerate" replaces the alert overlay link, "test" plays a sample alert on it.
export async function POST(request) {
  const user = await liveSeller(await getSession());
  if (!user) return fail("Not signed in", 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  await tipSettingsFor(user.id);
  if (body?.action === "regenerate") {
    const settings = await prisma.tipSettings.update({ where: { userId: user.id }, data: { alertToken: newOverlayToken() } });
    return ok({ settings: view(settings) });
  }
  if (body?.action === "test") {
    const limit = await rateLimit(`tip-alert-test:${user.id}`, { limit: 6, windowMs: 60_000, failClosed: true });
    if (!limit.ok) return fail("Too many test alerts. Wait a minute and try again.", 429);
    const settings = await prisma.tipSettings.update({ where: { userId: user.id }, data: { testAlertAt: new Date() } });
    return ok({ settings: view(settings), testAt: settings.testAlertAt.toISOString() });
  }
  if (body?.action === "announce-test") {
    const settings = await prisma.tipSettings.findUnique({ where: { userId: user.id }, select: { announceWebhookUrl: true } });
    const url = discordWebhookUrl(openSecret("tipAnnounceWebhookUrl", user.id, settings?.announceWebhookUrl));
    if (!url) return fail("Add a Discord webhook URL and save it first.");
    const limit = await rateLimit(`tip-announce-test:${user.id}`, { limit: 5, windowMs: 60_000, failClosed: true });
    if (!limit.ok) return fail("Too many test messages. Wait a minute and try again.", 429);
    try {
      const response = await fetch(url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "quickpay",
          allowed_mentions: { parse: [] },
          embeds: [{ title: "Test announcement", description: "New tips will appear in this channel.", color: 0xb66dff, footer: { text: "quickpay" } }],
        }),
      });
      if (!response.ok) return fail("Discord rejected the webhook. Check the URL.", 502);
    } catch {
      return fail("Could not reach Discord. Try again.", 502);
    }
    return ok({ sent: true });
  }
  return fail("Unknown action");
}
