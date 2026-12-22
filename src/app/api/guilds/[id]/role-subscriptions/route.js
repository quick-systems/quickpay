import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager } from "@/lib/guilds";
import {
  SUBSCRIPTION_PRODUCT_SELECT,
  parseSubscriptionProductInput,
  serialiseSubscriptionProduct,
} from "@/lib/role-subscriptions";
import { withActiveSlots } from "@/lib/product-slots";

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
    select: { id: true, roles: true, botRolePosition: true, ownerId: true },
  });

  const parsed = parseSubscriptionProductInput(body, guild);
  if (parsed.error) return fail(parsed.error);

  // An active subscription takes one of the server owner's active-product slots.
  const created = await withActiveSlots(prisma, guild?.ownerId, parsed.data.active === false ? 0 : 1, (tx) =>
    tx.roleSubscriptionProduct.create({ data: { guildId: id, ...parsed.data }, select: SUBSCRIPTION_PRODUCT_SELECT })
  );
  if (created.refused) return created.refused;
  const product = created.value;
  await prisma.guild.update({ where: { id }, data: { setupCompleted: true } });

  return ok({ product: { ...serialiseSubscriptionProduct(product), subscribers: 0 } }, { status: 201 });
}
