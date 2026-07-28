import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { isCurrency } from "@/lib/currencies";


/** Loads a button only when it belongs to a website the user owns. */
async function ownedButton(id, userId) {
  return prisma.checkoutButton.findFirst({
    where: { id, website: { ownerId: userId } },
    select: { id: true },
  });
}

export async function PATCH(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  if (!(await ownedButton(id, session.user.id))) return fail("Unknown button", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const data = {};

  if (typeof body?.name === "string") {
    const name = body.name.trim();
    if (!name) return fail("Give the button a name");
    data.name = name;
  }

  if (body?.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 2) return fail("Price must be at least 2.00");
    data.price = price;
  }

  if (body?.currency !== undefined) {
    const currency = String(body.currency).toUpperCase();
    if (!isCurrency(currency)) return fail("Unsupported currency");
    data.currency = currency;
  }

  if (body?.redirectUrl !== undefined) {
    data.redirectUrl = body.redirectUrl?.trim() || null;
  }

  const button = await prisma.checkoutButton.update({
    where: { id },
    data,
    select: { id: true, name: true, price: true, currency: true, redirectUrl: true },
  });

  return ok({ button: { ...button, price: Number(button.price) } });
}

export async function DELETE(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  if (!(await ownedButton(id, session.user.id))) return fail("Unknown button", 404);

  await prisma.checkoutButton.delete({ where: { id } });
  return ok({ deleted: true });
}
