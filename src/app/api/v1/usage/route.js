import { prisma } from "@/lib/prisma";
import { withApiKey } from "@/lib/api-v1";
import { usageReport } from "@/lib/api-v1-data";

export const dynamic = "force-dynamic";

/** GET /api/v1/usage: the plan's resources and limits, and this key's requests. Scope usage:read. */
export async function GET(request) {
  return withApiKey(request, "usage:read", ({ key, seller }) => usageReport(prisma, { seller, key }));
}
