import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { buttonCurrency, buttonName, buttonPrice } from "@/lib/button-input";
import { normaliseOrigin, returnAddress } from "@/lib/origin";

/** Loads a button only when it belongs to a website the user owns. */
async function ownedButton(id, userId) {
  return prisma.checkoutButton.findFirst({
    where: { id, website: { ownerId: userId } },
    select: { id: true, price: true, currency: true, website: { select: { domain: true } } },
  });
}

export async function PATCH(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const current = await ownedButton(id, session.user.id);
  if (!current) return fail("Unknown button", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const data = {};

  if (body?.name !== undefined) {
    const name = buttonName(body.name);
    if (name.error) return fail(name.error);
    data.name = name.value;
  }

  if (body?.currency !== undefined) {
    const currency = buttonCurrency(body.currency);
    if (currency.error) return fail(currency.error);
    data.currency = currency.value;
  }

  if (body?.price !== undefined || data.currency !== undefined) {
    const currency = data.currency ?? current.currency;
    const price = buttonPrice(body?.price !== undefined ? body.price : Number(current.price), currency);
    if (price.error) return fail(price.error);
    data.price = price.value;
  }

  if (body?.redirectUrl !== undefined) {
    const redirect = returnAddress(body.redirectUrl, normaliseOrigin(current.website?.domain));
    if (redirect.error) return fail(redirect.error);
    data.redirectUrl = redirect.value;
  }

  if (Object.keys(data).length === 0) return fail("Nothing to update");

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
