import { Prisma } from "@prisma/client";

import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager } from "@/lib/guilds";
import { OUT_OF_CODES } from "@/lib/product-codes";
import { parseProductInput, PRODUCT_SELECT, serialiseProduct } from "@/lib/product-input";
import { expireProductCheckouts } from "@/lib/pay-link";
import { withActiveSlots } from "@/lib/product-slots";

const PAYING = "Someone is paying for this product right now. Pause it instead, or try again in half an hour.";
const CHECKOUT_FIELDS = ["price", "currency", "grantRoleId", "roleDurationDays", "deliveryMessage", "useCodes", "perUserLimit"];

function changesOpenCheckouts(before, data) {
  if (data.active === false && before.active !== false) return true;
  return CHECKOUT_FIELDS.some((key) => key in data && String(data[key] ?? "") !== String(before[key] ?? ""));
}

async function loadOwned(id, userId) {
  const product = await prisma.guildProduct.findUnique({
    where: { id },
    select: { ...PRODUCT_SELECT, guildId: true },
  });
  if (!product) return null;
  if (!(await assertGuildManager(product.guildId, userId))) return null;
  return product;
}

export async function PATCH(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const product = await loadOwned(id, session.user.id);
  if (!product) return fail("Unknown product", 404);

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

  const roleUnchanged = body?.grantRoleId !== undefined && body.grantRoleId === product.grantRoleId;
  const input = roleUnchanged ? { ...body } : body;
  if (roleUnchanged) delete input.grantRoleId;

  const parsed = parseProductInput(input, guild, { partial: true, current: product });
  if (parsed.error) return fail(parsed.error);

  // Switching a paused product back on takes an active-product slot; every other edit needs none.
  const activating = parsed.data.active === true && product.active === false;
  const saved = await withActiveSlots(prisma, guild?.ownerId, activating ? 1 : 0, (tx) =>
    tx.guildProduct.update({
      where: { id },
      data: parsed.data.tipSettings === null ? { ...parsed.data, tipSettings: Prisma.DbNull } : parsed.data,
      select: PRODUCT_SELECT,
    })
  );
  if (saved.refused) return saved.refused;
  const updated = saved.value;

  let closedCheckouts = 0;
  if (changesOpenCheckouts(product, parsed.data)) {
    const checkouts = await expireProductCheckouts(id);
    closedCheckouts = checkouts.expired;
    if (checkouts.open > 0) console.error(`product ${id} changed with ${checkouts.open} checkout(s) still open`);
  }

  return ok({ product: serialiseProduct(updated), closedCheckouts });
}

export async function DELETE(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const product = await loadOwned(id, session.user.id);
  if (!product) return fail("Unknown product", 404);

  const holding = await prisma.productCode.count({
    where: { productId: id, saleId: null, reservedUntil: { gt: new Date() } },
  });
  if (holding > 0) return fail(PAYING, 409);

  const waiting = await prisma.sale.count({
    where: { productId: id, delivered: false, deliveryCode: null, deliveryError: OUT_OF_CODES, refundedAt: null },
  });
  if (waiting > 0) {
    return fail(
      `${waiting} paid ${waiting === 1 ? "order is" : "orders are"} waiting for a code from this product. Add codes or refund ${waiting === 1 ? "it" : "them"} before deleting it.`,
      409
    );
  }

  await prisma.guildProduct.updateMany({ where: { id }, data: { active: false } });
  const checkouts = await expireProductCheckouts(id);
  if (checkouts.open > 0) {
    if (product.active) await prisma.guildProduct.updateMany({ where: { id }, data: { active: true } });
    return fail(PAYING, 409);
  }

  await prisma.guildProduct.delete({ where: { id } });
  return ok({ deleted: true });
}
