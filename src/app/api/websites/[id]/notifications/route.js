import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { discordWebhookUrl } from "@/lib/discord-webhook";
import { openSecret, sealSecret } from "@/lib/stored-secret";
import { PLAN_FIELDS, PlanLimitError, featureCheck, planErrorResponse } from "@/lib/plan-features";
import { WEBSITE_EVENTS, turnedOn, websiteNotificationsInput, websiteNotificationsOf } from "@/lib/notification-settings";

const view = (website) => ({
  webhookUrl: openSecret("websiteNotifyWebhookUrl", website.id, website.notifyWebhookUrl),
  ...websiteNotificationsOf(website.notifications),
});

// A website's seller notifications: a Discord webhook in the seller's own channel and the events posted there.
// Setting a new destination or turning an event on needs the automations feature (Pro and Network). Turning events
// off, clearing the destination and changing milestone steps work on every plan, and what a seller set up before a
// downgrade keeps posting.
export async function PATCH(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const website = await prisma.website.findFirst({
    where: { id, ownerId: workspace.sellerId },
    select: { id: true, notifyWebhookUrl: true, notifications: true },
  });
  if (!website) return fail("Unknown website", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const data = {};
  let newDestination = false;
  if (body?.webhookUrl !== undefined) {
    if (body.webhookUrl !== null && typeof body.webhookUrl !== "string") return fail("That is not a Discord webhook URL");
    const raw = (body.webhookUrl ?? "").trim();
    const url = raw ? discordWebhookUrl(raw) : null;
    if (raw && !url) return fail("That is not a Discord webhook URL");
    const before = openSecret("websiteNotifyWebhookUrl", website.id, website.notifyWebhookUrl);
    newDestination = Boolean(url) && url !== before;
    // Anyone holding a Discord webhook address can post into that channel, so it is stored sealed.
    data.notifyWebhookUrl = sealSecret("websiteNotifyWebhookUrl", website.id, url);
  }

  let enabling = [];
  if (body?.notifications !== undefined) {
    const input = websiteNotificationsInput(body.notifications, website.notifications);
    if (input.error) return fail(input.error);
    enabling = turnedOn(websiteNotificationsOf(website.notifications), input.value, WEBSITE_EVENTS);
    data.notifications = input.value;
  }
  if (Object.keys(data).length === 0) return fail("Nothing to update");

  if (newDestination || enabling.length > 0) {
    const seller = await prisma.user.findUnique({ where: { id: workspace.sellerId }, select: PLAN_FIELDS });
    const plan = featureCheck(seller, "automations");
    if (!plan.allowed) return planErrorResponse(new PlanLimitError(plan.message, { code: "plan_feature", upgrade: plan.upgrade }));
  }

  const updated = await prisma.website.update({
    where: { id },
    data,
    select: { id: true, notifyWebhookUrl: true, notifications: true },
  });
  return ok({ notifications: view(updated) });
}
