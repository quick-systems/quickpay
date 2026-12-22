import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { affiliateInput } from "@/lib/affiliates";
import { AFFILIATE_SELECT, affiliateView } from "@/lib/affiliate-accounts";
import { PLAN_FIELDS, PlanLimitError, featureCheck, planErrorResponse } from "@/lib/plan-features";

const MAX_AFFILIATES = 500;

export async function POST(request) {
  const workspace = await apiWorkspace("affiliates.manage");
  if (workspace.response) return workspace.response;
  const sellerId = workspace.sellerId;

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const input = affiliateInput(body);
  if (input.error) return fail(input.error);

  const [count, clash, seller] = await Promise.all([
    prisma.affiliate.count({ where: { sellerId } }),
    prisma.affiliate.findFirst({ where: { sellerId, code: input.data.code }, select: { id: true } }),
    prisma.user.findUnique({ where: { id: sellerId }, select: { email: true, deletedAt: true, deletionRequestedAt: true, ...PLAN_FIELDS } }),
  ]);
  if (!seller || seller.deletedAt || seller.deletionRequestedAt) return fail("This account is being deleted", 409);
  // A new affiliate needs a plan with affiliates. Affiliates a seller already has keep attributing on any plan.
  const plan = featureCheck(seller, "affiliates");
  if (!plan.allowed) return planErrorResponse(new PlanLimitError(plan.message, { code: "plan_feature", upgrade: plan.upgrade }));
  if (count >= MAX_AFFILIATES) return fail(`You can have at most ${MAX_AFFILIATES} affiliates`, 409);
  if (clash) return fail("Another affiliate already uses that code", 409);
  if (input.data.email && input.data.email === String(seller.email ?? "").toLowerCase()) return fail("That is your own email. Use the affiliate's email, or leave it empty");

  try {
    const affiliate = await prisma.affiliate.create({
      data: { ...input.data, sellerId, userId: null },
      select: AFFILIATE_SELECT,
    });
    return ok({ affiliate: affiliateView(affiliate) }, { status: 201 });
  } catch (error) {
    if (error?.code === "P2002") return fail("Another affiliate already uses that code", 409);
    throw error;
  }
}
