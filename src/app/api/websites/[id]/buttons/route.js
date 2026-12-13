import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { buttonCurrency, buttonName, buttonPrice } from "@/lib/button-input";
import { normaliseOrigin, returnAddress } from "@/lib/origin";
import { parseTipSettings, tipSettingsOf } from "@/lib/tip-input";

const CLOSED = Symbol("closed");

export async function POST(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const website = await prisma.website.findFirst({
    where: { id, ownerId: session.user.id },
    select: { id: true, domain: true },
  });
  if (!website) return fail("Unknown website", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const name = buttonName(body?.name);
  if (name.error) return fail(name.error);

  const currency = body?.currency === undefined || body?.currency === null ? { value: "PLN" } : buttonCurrency(body.currency);
  if (currency.error) return fail(currency.error);

  const tip = parseTipSettings(body?.tip ?? null, currency.value);
  if (tip.error) return fail(tip.error);
  const price = tip.value ? { value: tip.value.suggested[0] ?? tip.value.min } : buttonPrice(body?.price, currency.value);
  if (price.error) return fail(price.error);

  const redirect = returnAddress(body?.redirectUrl, normaliseOrigin(website.domain));
  if (redirect.error) return fail(redirect.error);

  const userId = session.user.id;
  const button = await prisma.$transaction(async (tx) => {
    const live = await tx.user.updateMany({
      where: { id: userId, deletedAt: null, deletionRequestedAt: null },
      data: { updatedAt: new Date() },
    });
    if (live.count === 0) return CLOSED;
    const owned = await tx.website.findFirst({ where: { id, ownerId: userId }, select: { id: true } });
    if (!owned) return null;
    return tx.checkoutButton.create({
      data: {
        websiteId: id,
        name: name.value,
        price: price.value,
        currency: currency.value,
        redirectUrl: redirect.value,
        ...(tip.value ? { tipSettings: tip.value } : {}),
      },
      select: { id: true, name: true, price: true, currency: true, tipSettings: true },
    });
  });
  if (button === CLOSED) return fail("This account is being deleted", 409);
  if (!button) return fail("Unknown website", 404);

  const { tipSettings, ...created } = button;
  return ok({ button: { ...created, price: Number(button.price), tip: tipSettingsOf(tipSettings, button.currency) } }, { status: 201 });
}
