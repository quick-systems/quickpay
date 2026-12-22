import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { apiWorkspace } from "@/lib/workspace";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { replayNow } from "@/lib/webhook-deliveries";

export const dynamic = "force-dynamic";

const REFUSED = {
  not_found: ["Unknown delivery", 404],
  body_cleared: ["The body of this event is no longer kept, so it cannot be sent again", 409],
  not_retryable: ["This delivery can no longer be sent again", 409],
  busy: ["This delivery is being sent right now", 409],
};

/**
 * Sends a past delivery again to its endpoint, on every plan: a new attempt with the same body and event id, signed
 * with the current time. A receiver that stores event ids handles it once.
 */
export async function POST(_request, { params }) {
  const workspace = await apiWorkspace("webhooks.retry");
  if (workspace.response) return workspace.response;
  const limit = await rateLimit(`webhook-retry:${workspace.sellerId}`, { limit: 30, windowMs: 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const { id, deliveryId } = await params;
  const website = await prisma.website.findFirst({ where: { id: String(id), ownerId: workspace.sellerId }, select: { id: true } });
  if (!website) return fail("Unknown website", 404);
  const delivery = await prisma.webhookDelivery.findFirst({ where: { id: String(deliveryId), websiteId: website.id }, select: { id: true } });
  if (!delivery) return fail("Unknown delivery", 404);

  const outcome = await replayNow(prisma, { deliveryId: delivery.id, sellerId: workspace.sellerId });
  if (outcome.error) {
    const [message, status] = REFUSED[outcome.error] ?? REFUSED.not_retryable;
    return fail(message, status);
  }
  const { result } = outcome;
  return ok({ delivered: Boolean(result.ok), status: result.status ?? null, reason: result.reason ?? null, state: result.state ?? (result.ok ? "delivered" : "failed") });
}
