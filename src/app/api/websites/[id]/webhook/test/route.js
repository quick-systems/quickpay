import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { deliverWebhook } from "@/lib/deliver-webhook";
import { websiteWebhookSecret } from "@/lib/stored-secret";

export const dynamic = "force-dynamic";

export async function POST(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const website = await prisma.website.findFirst({
    where: { id, ownerId: workspace.sellerId },
    select: { id: true, webhookUrl: true, webhookSecret: true },
  });
  if (!website) return fail("Unknown website", 404);
  if (!website.webhookUrl) return fail("Add a webhook URL first", 422);

  const result = await deliverWebhook(website.webhookUrl, websiteWebhookSecret(website), "test", {
    website_id: website.id,
    message: "This is a test event from quickpay.",
  }, { websiteId: website.id, sellerId: workspace.sellerId, test: true });

  if (!result.ok) {
    if (result.reason === "invalid_url") {
      return fail("Webhook URLs must use https. Save an https URL and try again.", 422);
    }
    if (result.reason === "blocked_host") {
      return fail("That host is not allowed - point the webhook at a public URL.", 422);
    }
    return fail(
      result.status
        ? `Your endpoint responded with ${result.status}`
        : `Could not reach your endpoint (${result.reason || "error"})`,
      502
    );
  }

  return ok({ delivered: true, status: result.status, deliveryId: result.deliveryId ?? null });
}
