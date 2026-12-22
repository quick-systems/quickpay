import { ok, fail } from "@/lib/api";
import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { PLAN_FIELDS, featureCheck, planErrorResponse, PlanLimitError } from "@/lib/plan-features";
import { findCustomer, noteInput } from "@/lib/customers";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Adds an internal note about a customer. Pro and Network (advanced analytics): notes written before a downgrade
 * stay readable, only new ones need the plan. Notes are for the seller's team and never reach the buyer.
 */
export async function POST(request, { params }) {
  const workspace = await apiWorkspace("customers.manage");
  if (workspace.response) return workspace.response;
  const { id } = await params;
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  const input = noteInput(body);
  if (input.error) return fail(input.error);

  const seller = await prisma.user.findUnique({ where: { id: workspace.sellerId }, select: PLAN_FIELDS });
  const plan = featureCheck(seller, "advancedAnalytics");
  if (!plan.allowed) return planErrorResponse(new PlanLimitError(plan.message, { code: "plan_feature", upgrade: plan.upgrade }));
  const limit = await rateLimit(`customer-note:${workspace.userId}`, { limit: 60, windowMs: 60 * 60_000 });
  if (!limit.ok) return fail("Too many requests", 429);

  const customer = await findCustomer(prisma, workspace.sellerId, id);
  if (!customer) return fail("Unknown customer", 404);
  const note = await prisma.customerNote.create({
    data: { sellerId: workspace.sellerId, customerKey: customer.key, body: input.value, authorId: workspace.userId },
    select: { id: true, body: true, createdAt: true },
  });
  return ok({ note });
}
