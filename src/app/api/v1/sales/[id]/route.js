import { prisma } from "@/lib/prisma";
import { apiError, withApiKey } from "@/lib/api-v1";
import { getSale } from "@/lib/api-v1-data";

export const dynamic = "force-dynamic";

/** GET /api/v1/sales/{id}: one of the key owner's sales. Another seller's sale is answered like a missing one. */
export async function GET(request, { params }) {
  const { id } = await params;
  return withApiKey(request, "sales:read", async ({ key }) => {
    const sale = await getSale(prisma, key.sellerId, id);
    return sale ? { data: sale } : apiError(404, "not_found", "No such sale.");
  });
}
