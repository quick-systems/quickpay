import { prisma } from "@/lib/prisma";
import { apiError, withApiKey } from "@/lib/api-v1";
import { listSubscriptions } from "@/lib/api-v1-data";

export const dynamic = "force-dynamic";

/** GET /api/v1/subscriptions: the key owner's subscriptions, newest first. Scope subscriptions:read. */
export async function GET(request) {
  return withApiKey(request, "subscriptions:read", async ({ key }) => {
    const result = await listSubscriptions(prisma, key.sellerId, new URL(request.url).searchParams);
    return result.error ? apiError(400, "invalid_request", result.error) : result.value;
  });
}
