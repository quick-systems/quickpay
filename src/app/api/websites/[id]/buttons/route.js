import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { isCurrency } from "@/lib/currencies";


export async function POST(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const website = await prisma.website.findFirst({
    where: { id, ownerId: session.user.id },
    select: { id: true },
  });
  if (!website) return fail("Unknown website", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) return fail("Give the button a name");

  const price = Number(body?.price);
  if (!Number.isFinite(price) || price < 2) {
    // Stripe's fixed fee makes anything smaller lose the seller money.
    return fail("Price must be at least 2.00");
  }

  const currency = isCurrency(body?.currency) ? String(body.currency).toUpperCase() : "PLN";

  const button = await prisma.checkoutButton.create({
    data: { websiteId: id, name, price, currency, redirectUrl: body?.redirectUrl?.trim() || null },
    select: { id: true, name: true, price: true, currency: true },
  });

  return ok({ button: { ...button, price: Number(button.price) } }, { status: 201 });
}
