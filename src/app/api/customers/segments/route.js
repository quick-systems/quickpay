import { ok, fail } from "@/lib/api";
import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { PLAN_FIELDS, featureCheck, planErrorResponse, PlanLimitError } from "@/lib/plan-features";
import { MAX_SEGMENTS, segmentInput } from "@/lib/customer-filters";

export const dynamic = "force-dynamic";

/** Saves the customer list's filters as a segment. Pro and Network (advanced analytics). */
export async function POST(request) {
  const workspace = await apiWorkspace("customers.manage");
  if (workspace.response) return workspace.response;
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  const input = segmentInput(body);
  if (input.error) return fail(input.error);

  const [seller, count] = await Promise.all([
    prisma.user.findUnique({ where: { id: workspace.sellerId }, select: PLAN_FIELDS }),
    prisma.customerSegment.count({ where: { sellerId: workspace.sellerId } }),
  ]);
  const plan = featureCheck(seller, "advancedAnalytics");
  if (!plan.allowed) return planErrorResponse(new PlanLimitError(plan.message, { code: "plan_feature", upgrade: plan.upgrade }));
  if (count >= MAX_SEGMENTS) return fail("You have saved 20 segments. Delete one first.", 409);

  const segment = await prisma.customerSegment.create({
    data: { sellerId: workspace.sellerId, name: input.data.name, filters: input.data.filters, createdById: workspace.userId },
    select: { id: true, name: true, filters: true },
  });
  return ok({ segment });
}
