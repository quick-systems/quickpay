import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { apiWorkspace } from "@/lib/workspace";
import { endpointInput, updateEndpoint } from "@/lib/webhook-endpoint-admin";

export const dynamic = "force-dynamic";

async function ownedWebsite(id, sellerId) {
  return prisma.website.findFirst({ where: { id: String(id), ownerId: sellerId }, select: { id: true } });
}

/** Changes an extra endpoint's address, description, events or switch. The secret is never part of the answer. */
export async function PATCH(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;
  const { id, endpointId } = await params;
  const website = await ownedWebsite(id, workspace.sellerId);
  if (!website) return fail("Unknown website", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  const input = endpointInput(body, { partial: true });
  if (input.error) return fail(input.error);
  if (Object.keys(input.data).length === 0) return fail("Nothing to update");

  const result = await updateEndpoint(prisma, { websiteId: website.id, sellerId: workspace.sellerId, endpointId: String(endpointId), input: input.data });
  if (result.closed) return fail("This account is being deleted", 409);
  if (result.missing) return fail("Unknown webhook endpoint", 404);
  if (result.refused) return Response.json({ error: true, ...result.refused }, { status: 403 });
  return ok({ endpoint: result.endpoint });
}

/** Removes an extra endpoint. Its deliveries go with it, so nothing queued for it is sent anywhere else. */
export async function DELETE(_request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;
  const { id, endpointId } = await params;
  const website = await ownedWebsite(id, workspace.sellerId);
  if (!website) return fail("Unknown website", 404);
  const removed = await prisma.webhookEndpoint.deleteMany({ where: { id: String(endpointId), websiteId: website.id } });
  if (!removed.count) return fail("Unknown webhook endpoint", 404);
  return ok({ removed: true });
}
