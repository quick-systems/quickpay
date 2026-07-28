import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager } from "@/lib/guilds";
import { isCurrency } from "@/lib/currencies";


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

  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) return fail("Give the product a name");

  const price = Number(body?.price);
  if (!Number.isFinite(price) || price < 2) return fail("Price must be at least 2.00");

  const currency = isCurrency(body?.currency) ? String(body.currency).toUpperCase() : "PLN";

  const grantRoleId = typeof body?.grantRoleId === "string" ? body.grantRoleId.trim() || null : null;
  const deliveryMessage =
    typeof body?.deliveryMessage === "string" ? body.deliveryMessage.trim().slice(0, 1500) || null : null;
  if (!grantRoleId && !deliveryMessage) {
    return fail("Give the product a role to grant, a delivery message, or both");
  }

  const product = await prisma.guildProduct.create({
    data: {
      guildId: id,
      name,
      price,
      currency,
      grantRoleId,
      deliveryMessage,
    },
    select: { id: true, name: true, price: true, currency: true, grantRoleId: true, deliveryMessage: true },
  });

  // The first product is what makes a server actually usable.
  await prisma.guild.update({ where: { id }, data: { setupCompleted: true } });

  return ok({ product: { ...product, price: Number(product.price) } }, { status: 201 });
}
