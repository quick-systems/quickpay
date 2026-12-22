import { prisma } from "@/lib/prisma";
import { apiError, withApiKey } from "@/lib/api-v1";
import { listSales } from "@/lib/api-v1-data";

export const dynamic = "force-dynamic";

/** GET /api/v1/sales: the key owner's sales, newest first. Scope sales:read. */
export async function GET(request) {
  return withApiKey(request, "sales:read", async ({ key }) => {
    const result = await listSales(prisma, key.sellerId, new URL(request.url).searchParams);
    return result.error ? apiError(400, "invalid_request", result.error) : result.value;
  });
}
