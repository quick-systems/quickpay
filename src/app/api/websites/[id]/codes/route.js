import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { codeInput } from "@/lib/discounts";
import { PLAN_FIELDS, PlanLimitError, planErrorResponse } from "@/lib/plan-features";
import { promotionPlanCheck } from "@/lib/promotions";

const CODE_SELECT = {
  id: true,
  code: true,
  kind: true,
  percentOff: true,
  amountOff: true,
  currency: true,
  startsAt: true,
  expiresAt: true,
  productIds: true,
  maxUses: true,
  usedCount: true,
  active: true,
  createdAt: true,
};

const MAX_WEBSITE_CODES = 200;

const codeView = (code) => ({ ...code, amountOff: code.amountOff === null ? null : Number(code.amountOff) });

export async function POST(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const website = await prisma.website.findFirst({
    where: { id, ownerId: workspace.sellerId },
    select: { id: true, buttons: { select: { id: true } }, _count: { select: { discountCodes: true } } },
  });
  if (!website) return fail("Unknown website", 404);
  if (website._count.discountCodes >= MAX_WEBSITE_CODES) return fail(`A website can have at most ${MAX_WEBSITE_CODES} codes`, 409);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const input = codeInput(body, { productIds: website.buttons.map((button) => button.id) });
  if (input.error) return fail(input.error);
  const seller = await prisma.user.findUnique({ where: { id: workspace.sellerId }, select: PLAN_FIELDS });
  const refused = promotionPlanCheck(seller, input.data);
  if (refused) return planErrorResponse(new PlanLimitError(refused.message, { code: "plan_feature", upgrade: refused.upgrade }));

  const existing = await prisma.discountCode.findFirst({ where: { websiteId: id, code: input.data.code }, select: { id: true } });
  if (existing) return fail("That code already exists on this website", 409);

  try {
    const created = await prisma.discountCode.create({ data: { ...input.data, websiteId: id }, select: CODE_SELECT });
    return ok({ code: codeView(created) }, { status: 201 });
  } catch (error) {
    if (error?.code === "P2002") return fail("That code already exists on this website", 409);
    throw error;
  }
}
