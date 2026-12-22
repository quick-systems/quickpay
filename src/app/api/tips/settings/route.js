import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { discordWebhookUrl } from "@/lib/discord-webhook";
import { rateLimit } from "@/lib/rate-limit";
import { newOverlayToken, tipSettingsFor } from "@/lib/tips";
import { openSecret, sealSecret } from "@/lib/stored-secret";
import { PLAN_FIELDS, planErrorResponse } from "@/lib/plan-features";
import { parseOverlaySettings, readOverlay } from "@/lib/overlay-settings";
import { overlaySaveRefusal } from "@/lib/overlay-plan";

const view = (settings) => ({
  alertToken: settings.alertToken,
  supportersToken: settings.supportersToken ?? null,
  announceWebhookUrl: openSecret("tipAnnounceWebhookUrl", settings.userId, settings.announceWebhookUrl),
  overlay: readOverlay(settings.overlay),
  overlaySaved: Boolean(settings.overlay),
});

async function liveSeller(session) {
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, deletedAt: true, deletionRequestedAt: true, ...PLAN_FIELDS },
  });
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
  const webhook = typeof body?.announceWebhookUrl === "string" || body?.announceWebhookUrl === null;
  const overlay = body?.overlay !== undefined;
  if (!webhook && !overlay) return fail("Nothing to update");

  const current = await tipSettingsFor(user.id);
  const data = {};
  if (webhook) {
    const raw = (body.announceWebhookUrl ?? "").trim();
    const url = raw ? discordWebhookUrl(raw) : null;
    if (raw && !url) return fail("That is not a Discord webhook URL");
    data.announceWebhookUrl = sealSecret("tipAnnounceWebhookUrl", user.id, url);
  }
  if (overlay) {
    const limit = await rateLimit(`tip-overlay-save:${user.id}`, { limit: 30, windowMs: 60_000 });
    if (!limit.ok) return fail("Too many changes. Wait a minute and try again.", 429);
    const parsed = parseOverlaySettings(body.overlay, current.overlay);
    if (parsed.error) return fail(parsed.error);
    // The custom look is Pro. A seller who downgraded keeps what they stored and can save it again unchanged.
    const refused = overlaySaveRefusal(user, parsed.value, current.overlay);
    if (refused) return planErrorResponse(refused);
    data.overlay = parsed.value;
  }

  const settings = await prisma.tipSettings.update({ where: { userId: user.id }, data });
  return ok({ settings: view(settings) });
}

// action "regenerate" replaces an overlay link, "test" plays a sample event on it. overlay "supporters" picks the
// supporters list; anything else means the alert overlay.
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
  const supporters = body?.overlay === "supporters";
  if (body?.action === "regenerate") {
    const data = supporters ? { supportersToken: newOverlayToken() } : { alertToken: newOverlayToken() };
    const settings = await prisma.tipSettings.update({ where: { userId: user.id }, data });
    return ok({ settings: view(settings) });
  }
  if (body?.action === "test") {
    const limit = await rateLimit(`tip-alert-test:${user.id}`, { limit: 6, windowMs: 60_000, failClosed: true });
    if (!limit.ok) return fail("Too many test alerts. Wait a minute and try again.", 429);
    const at = new Date();
    const settings = await prisma.tipSettings.update({ where: { userId: user.id }, data: supporters ? { supportersTestAt: at } : { testAlertAt: at } });
    return ok({ settings: view(settings), testAt: at.toISOString() });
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
