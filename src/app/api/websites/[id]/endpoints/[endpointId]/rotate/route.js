import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { apiWorkspace } from "@/lib/workspace";
import { rotateEndpointSecret } from "@/lib/webhook-endpoint-admin";

export const dynamic = "force-dynamic";

/** A new signing secret for an extra endpoint, given out in this answer only. The old one stops working at once. */
export async function POST(_request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;
  const { id, endpointId } = await params;
  const website = await prisma.website.findFirst({ where: { id: String(id), ownerId: workspace.sellerId }, select: { id: true } });
  if (!website) return fail("Unknown website", 404);
  const result = await rotateEndpointSecret(prisma, { websiteId: website.id, endpointId: String(endpointId) });
  if (result.missing) return fail("Unknown webhook endpoint", 404);
  return ok({ secret: result.secret });
}
