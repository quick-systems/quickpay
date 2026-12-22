import { prisma } from "@/lib/prisma";
import { apiError, withApiKey } from "@/lib/api-v1";
import { listProducts } from "@/lib/api-v1-data";

export const dynamic = "force-dynamic";

/** GET /api/v1/products: website products, Discord products and role subscription products, newest first. Scope products:read. */
export async function GET(request) {
  return withApiKey(request, "products:read", async ({ key }) => {
    const result = await listProducts(prisma, key.sellerId, new URL(request.url).searchParams);
    return result.error ? apiError(400, "invalid_request", result.error) : result.value;
  });
}
