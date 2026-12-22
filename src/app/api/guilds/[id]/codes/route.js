import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager } from "@/lib/guilds";
import { codeInput } from "@/lib/discounts";
import { PLAN_FIELDS, PlanLimitError, planErrorResponse } from "@/lib/plan-features";
import { promotionPlanCheck } from "@/lib/promotions";

const GUILD_CODE_SELECT = {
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

const guildCodeView = (code) => ({ ...code, amountOff: code.amountOff === null || code.amountOff === undefined ? null : Number(code.amountOff) });

// Discord codes follow the same rules as website codes (codeInput), and the same plan: a percent code with an
// optional last day and use limit on every plan, fixed amounts and product lists on advancedCoupons, a start date on
// scheduledPromotions. The plan is the one of the seller the server's payouts go to.
export async function POST(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  if (!(await assertGuildManager(id, session.user.id))) return fail("Unknown server", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const guild = await prisma.guild.findUnique({
    where: { id },
    select: { ownerId: true, products: { select: { id: true } } },
  });
  const input = codeInput(body, { productIds: (guild?.products ?? []).map((product) => product.id) });
  if (input.error) return fail(input.error);

  const seller = guild?.ownerId ? await prisma.user.findUnique({ where: { id: guild.ownerId }, select: PLAN_FIELDS }) : null;
  const refused = promotionPlanCheck(seller, input.data);
  if (refused) return planErrorResponse(new PlanLimitError(refused.message, { code: "plan_feature", upgrade: refused.upgrade }));

  const existing = await prisma.discountCode.findFirst({
    where: { guildId: id, code: input.data.code },
    select: { id: true },
  });
  if (existing) return fail("That code already exists");

  try {
    const created = await prisma.discountCode.create({
      data: { ...input.data, guildId: id },
      select: GUILD_CODE_SELECT,
    });
    return ok({ code: guildCodeView(created) }, { status: 201 });
  } catch (error) {
    if (error?.code === "P2002") return fail("That code already exists");
    throw error;
  }
}
