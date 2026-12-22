import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { apiWorkspace } from "@/lib/workspace";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { webhookEndpointSecret } from "@/lib/stored-secret";
import { sendEndpointTest, testSummary } from "@/lib/webhook-endpoint-admin";

export const dynamic = "force-dynamic";

/** Sends a signed test event to one extra endpoint now and reports what it answered. */
export async function POST(_request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;
  const limit = await rateLimit(`webhook-endpoint-test:${workspace.sellerId}`, { limit: 20, windowMs: 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const { id, endpointId } = await params;
  const endpoint = await prisma.webhookEndpoint.findFirst({
    where: { id: String(endpointId), websiteId: String(id), website: { ownerId: workspace.sellerId } },
    select: { id: true, websiteId: true, url: true, secret: true },
  });
  if (!endpoint) return fail("Unknown webhook endpoint", 404);
  const secret = webhookEndpointSecret(endpoint);
  if (!secret) return fail("The signing secret of this endpoint cannot be read. Rotate it and try again.", 409);

  const result = await sendEndpointTest(prisma, { endpoint, secret, sellerId: workspace.sellerId });
  return ok({ test: testSummary(result) });
}
