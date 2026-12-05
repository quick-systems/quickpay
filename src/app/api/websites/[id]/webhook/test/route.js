import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { deliverWebhook } from "@/lib/deliver-webhook";

export const dynamic = "force-dynamic";

export async function POST(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const website = await prisma.website.findFirst({
    where: { id, ownerId: session.user.id },
    select: { id: true, webhookUrl: true, webhookSecret: true },
  });
  if (!website) return fail("Unknown website", 404);
  if (!website.webhookUrl) return fail("Add a webhook URL first", 422);

  const result = await deliverWebhook(website.webhookUrl, website.webhookSecret, "test", {
    website_id: website.id,
    message: "This is a test event from quickpay.",
  });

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

  return ok({ delivered: true, status: result.status });
}
