import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager } from "@/lib/guilds";
import { codeInput } from "@/lib/discounts";
import { PLAN_FIELDS, PlanLimitError, planErrorResponse } from "@/lib/plan-features";
import { promotionPlanCheck } from "@/lib/promotions";

const SELECT = {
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

const view = (code) => ({ ...code, amountOff: code.amountOff === null || code.amountOff === undefined ? null : Number(code.amountOff) });

export async function DELETE(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;

  const code = await prisma.discountCode.findUnique({
    where: { id },
    select: { id: true, guildId: true },
  });
  if (!code) return fail("Unknown code", 404);

  if (!code.guildId || !(await assertGuildManager(code.guildId, session.user.id))) {
    return fail("Unknown code", 404);
  }

  await prisma.discountCode.delete({ where: { id } });
  return ok({ deleted: true });
}

export async function PATCH(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const current = await prisma.discountCode.findUnique({
    where: { id },
    select: { ...SELECT, guildId: true, guild: { select: { ownerId: true, products: { select: { id: true } } } } },
  });
  if (!current || !current.guildId || !(await assertGuildManager(current.guildId, session.user.id))) {
    return fail("Unknown code", 404);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const input = codeInput(body, { productIds: (current.guild?.products ?? []).map((product) => product.id), current });
  if (input.error) return fail(input.error);

  const seller = current.guild?.ownerId ? await prisma.user.findUnique({ where: { id: current.guild.ownerId }, select: PLAN_FIELDS }) : null;
  const refused = promotionPlanCheck(seller, input.data, current);
  if (refused) return planErrorResponse(new PlanLimitError(refused.message, { code: "plan_feature", upgrade: refused.upgrade }));

  const updated = await prisma.discountCode.update({ where: { id }, data: input.data, select: SELECT });
  return ok({ code: view(updated) });
}
