import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { affiliateInput } from "@/lib/affiliates";
import { AFFILIATE_SELECT, affiliateView } from "@/lib/affiliate-accounts";
import { PLAN_FIELDS, PlanLimitError, featureCheck, planErrorResponse } from "@/lib/plan-features";

export async function PATCH(request, { params }) {
  const workspace = await apiWorkspace("affiliates.manage");
  if (workspace.response) return workspace.response;
  const sellerId = workspace.sellerId;

  const { id } = await params;
  const current = await prisma.affiliate.findFirst({ where: { id, sellerId }, select: { id: true, email: true, active: true } });
  if (!current) return fail("Unknown affiliate", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const input = affiliateInput(body, { editing: true });
  if (input.error) return fail(input.error);

  const data = { ...input.data };
  // Turning an affiliate back on is like adding one, so it needs a plan with affiliates. Editing or turning off an
  // affiliate a seller kept from an earlier plan always works.
  if (data.active === true && !current.active) {
    const seller = await prisma.user.findUnique({ where: { id: sellerId }, select: PLAN_FIELDS });
    const plan = featureCheck(seller, "affiliates");
    if (!plan.allowed) return planErrorResponse(new PlanLimitError(plan.message, { code: "plan_feature", upgrade: plan.upgrade }));
  }
  if ("email" in data && data.email !== current.email) {
    const seller = await prisma.user.findUnique({ where: { id: sellerId }, select: { email: true } });
    if (data.email && data.email === String(seller?.email ?? "").toLowerCase()) return fail("That is your own email. Use the affiliate's email, or leave it empty");
    // A new address is linked when its owner opens their page, not now.
    data.userId = null;
  }

  const affiliate = await prisma.affiliate.update({ where: { id }, data, select: AFFILIATE_SELECT });
  return ok({ affiliate: affiliateView(affiliate) });
}

export async function DELETE(request, { params }) {
  const workspace = await apiWorkspace("affiliates.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const current = await prisma.affiliate.findFirst({
    where: { id, sellerId: workspace.sellerId },
    select: { id: true, _count: { select: { referrals: true, payouts: true } } },
  });
  if (!current) return fail("Unknown affiliate", 404);
  if (current._count.referrals > 0 || current._count.payouts > 0) {
    return fail("This affiliate has sales or payouts on record. Turn them off instead, so the history stays.", 409);
  }

  await prisma.affiliate.delete({ where: { id } });
  return ok({ deleted: true });
}
