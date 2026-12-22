import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { apiWorkspace } from "@/lib/workspace";
import { PLAN_FIELDS } from "@/lib/plan-features";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { createEndpoint, endpointInput, listEndpoints, sendEndpointTest, testSummary } from "@/lib/webhook-endpoint-admin";
import { extraEndpointsCheck } from "@/lib/webhook-endpoints";

export const dynamic = "force-dynamic";

async function ownedWebsite(id, sellerId) {
  return prisma.website.findFirst({ where: { id: String(id), ownerId: sellerId }, select: { id: true } });
}

/** The website's extra endpoints and what the plan allows. Secrets are never part of the answer. */
export async function GET(_request, { params }) {
  const workspace = await apiWorkspace("webhooks.view");
  if (workspace.response) return workspace.response;
  const { id } = await params;
  const website = await ownedWebsite(id, workspace.sellerId);
  if (!website) return fail("Unknown website", 404);
  const seller = await prisma.user.findUnique({ where: { id: workspace.sellerId }, select: { id: true, ...PLAN_FIELDS } });
  const check = extraEndpointsCheck(seller);
  const endpoints = await listEndpoints(prisma, { websiteId: website.id, seller });
  return ok({ endpoints, allowed: check.allowed, limit: check.limit, upgrade: check.upgrade });
}

/**
 * Adds an extra endpoint (Network), then sends it a signed test event so the seller sees right away whether it
 * answers. The signing secret is in this answer only.
 */
export async function POST(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;
  const limit = await rateLimit(`webhook-endpoint-create:${workspace.sellerId}`, { limit: 20, windowMs: 60 * 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const { id } = await params;
  const website = await ownedWebsite(id, workspace.sellerId);
  if (!website) return fail("Unknown website", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  const input = endpointInput(body);
  if (input.error) return fail(input.error);

  const created = await createEndpoint(prisma, { websiteId: website.id, sellerId: workspace.sellerId, input: input.data });
  if (created.closed) return fail("This account is being deleted", 409);
  if (created.refused) return Response.json({ error: true, ...created.refused }, { status: 403 });

  let test = null;
  try {
    const result = await sendEndpointTest(prisma, { endpoint: { ...created.endpoint, websiteId: website.id }, secret: created.secret, sellerId: workspace.sellerId });
    test = testSummary(result);
  } catch (error) {
    console.error("the first test event of a new webhook endpoint failed:", error?.message || error);
    test = { delivered: false, status: null, reason: "error" };
  }
  return ok({ endpoint: created.endpoint, secret: created.secret, test }, { status: 201 });
}
