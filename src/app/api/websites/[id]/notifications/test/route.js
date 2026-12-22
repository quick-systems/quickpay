import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { discordWebhookUrl } from "@/lib/discord-webhook";
import { openSecret } from "@/lib/stored-secret";
import { postNotification } from "@/lib/seller-notifications";

// Sends one sample post to the website's notification channel, so the seller sees where posts land.
export async function POST(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const website = await prisma.website.findFirst({ where: { id, ownerId: workspace.sellerId }, select: { id: true, notifyWebhookUrl: true } });
  if (!website) return fail("Unknown website", 404);
  const url = discordWebhookUrl(openSecret("websiteNotifyWebhookUrl", website.id, website.notifyWebhookUrl));
  if (!url) return fail("Add a Discord webhook URL and save it first.");

  for (const [key, limit, windowMs] of [
    [`website-notify-test:user:${workspace.userId}`, 5, 60_000],
    [`website-notify-test:site:${id}`, 10, 60 * 60_000],
  ]) {
    const result = await rateLimit(key, { limit, windowMs, failClosed: true });
    if (!result.ok) return fail("Too many test messages. Wait a few minutes and try again.", 429);
  }

  try {
    const sent = await postNotification(url, {
      title: "Test notification",
      description: "If you can see this, your website notifications are wired up correctly.",
      color: "info",
    });
    if (sent === "held") return fail("Too many test messages. Wait a few minutes and try again.", 429);
    if (sent !== "sent") return fail("Discord rejected the webhook. Check the URL.", 502);
  } catch {
    return fail("Could not reach Discord. Try again.", 502);
  }
  return ok({ sent: true });
}
