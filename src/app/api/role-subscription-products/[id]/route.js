import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager } from "@/lib/guilds";
import { expireProductCheckouts } from "@/lib/pay-link";
import {
  BILLING_STATUSES,
  SUBSCRIPTION_PRODUCT_SELECT,
  parseSubscriptionProductInput,
  serialiseSubscriptionProduct,
} from "@/lib/role-subscriptions";
import { withActiveSlots } from "@/lib/product-slots";

const PAYING = "Someone is subscribing right now. Pause it instead, or try again in a minute.";
const CHECKOUT_FIELDS = ["name", "monthlyPrice", "yearlyPrice", "currency", "grantRoleId"];

async function loadOwned(id, userId) {
  const product = await prisma.roleSubscriptionProduct.findUnique({
    where: { id },
    select: { ...SUBSCRIPTION_PRODUCT_SELECT, guildId: true },
  });
  if (!product) return null;
  if (!(await assertGuildManager(product.guildId, userId))) return null;
  return product;
}

const live = (productId) => prisma.roleSubscription.count({ where: { productId, status: { in: BILLING_STATUSES } } });

export async function PATCH(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const product = await loadOwned(id, session.user.id);
  if (!product) return fail("Unknown subscription", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const guild = await prisma.guild.findUnique({
    where: { id: product.guildId },
    select: { id: true, roles: true, botRolePosition: true, ownerId: true },
  });
  const input = { ...body };
  if (input.grantRoleId !== undefined && input.grantRoleId === product.grantRoleId) delete input.grantRoleId;

  const parsed = parseSubscriptionProductInput(input, guild, {
    partial: true,
    current: { ...product, monthlyPrice: Number(product.monthlyPrice), yearlyPrice: product.yearlyPrice == null ? null : Number(product.yearlyPrice) },
  });
  if (parsed.error) return fail(parsed.error);

  // Switching a paused subscription back on takes an active-product slot; every other edit needs none.
  const activating = parsed.data.active === true && product.active === false;
  const saved = await withActiveSlots(prisma, guild?.ownerId, activating ? 1 : 0, (tx) =>
    tx.roleSubscriptionProduct.update({ where: { id }, data: parsed.data, select: SUBSCRIPTION_PRODUCT_SELECT })
  );
  if (saved.refused) return saved.refused;
  const updated = saved.value;

  const changed =
    (parsed.data.active === false && product.active) ||
    CHECKOUT_FIELDS.some((key) => key in parsed.data && String(parsed.data[key] ?? "") !== String(product[key] ?? ""));
  if (changed) await expireProductCheckouts(id);

  return ok({ product: { ...serialiseSubscriptionProduct(updated), subscribers: await live(id) } });
}

export async function DELETE(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const product = await loadOwned(id, session.user.id);
  if (!product) return fail("Unknown subscription", 404);

  const subscribers = await live(id);
  if (subscribers > 0) {
    return fail(
      `${subscribers} ${subscribers === 1 ? "member still pays" : "members still pay"} for this subscription. Pause it to stop new subscribers, or cancel them first.`,
      409
    );
  }

  await prisma.roleSubscriptionProduct.updateMany({ where: { id }, data: { active: false } });
  const checkouts = await expireProductCheckouts(id);
  if (checkouts.open > 0) {
    if (product.active) await prisma.roleSubscriptionProduct.updateMany({ where: { id }, data: { active: true } });
    return fail(PAYING, 409);
  }

  await prisma.roleSubscriptionProduct.delete({ where: { id } });
  return ok({ deleted: true });
}
