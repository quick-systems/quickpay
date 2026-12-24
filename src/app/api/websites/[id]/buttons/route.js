import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { buttonCurrency, buttonName, buttonPrice } from "@/lib/button-input";
import { localeInput } from "@/lib/buyer-locale";
import { normaliseOrigin, returnAddress } from "@/lib/origin";
import { parseTipSettings, tipSettingsOf } from "@/lib/tip-input";
import { withActiveSlots } from "@/lib/product-slots";
import { parseRecurringInput, recurringOf } from "@/lib/website-subscriptions";


export async function POST(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const website = await prisma.website.findFirst({
    where: { id, ownerId: workspace.sellerId },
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
  // Subscriptions are core on every plan: any seller can make a product recurring.
  const recurring = parseRecurringInput(body, { tipped: Boolean(tip.value) });
  if (recurring.error) return fail(recurring.error);

  const redirect = returnAddress(body?.redirectUrl, normaliseOrigin(website.domain));
  if (redirect.error) return fail(redirect.error);
  // No language of its own: the product speaks its website's.
  const locale = localeInput(body?.locale ?? null);
  if (locale.error) return fail(locale.error);

  const userId = workspace.sellerId;
  // A new product starts active, so it takes one of the plan's active-product slots.
  const result = await withActiveSlots(prisma, userId, 1, async (tx) => {
    const owned = await tx.website.findFirst({ where: { id, ownerId: userId }, select: { id: true } });
    if (!owned) return null;
    return tx.checkoutButton.create({
      data: {
        websiteId: id,
        name: name.value,
        price: price.value,
        currency: currency.value,
        redirectUrl: redirect.value,
        locale: locale.value,
        ...(tip.value ? { tipSettings: tip.value } : {}),
        ...recurring.data,
      },
      select: { id: true, name: true, price: true, currency: true, tipSettings: true, interval: true, trialDays: true, graceDays: true, locale: true },
    });
  });
  if (result.refused) return result.refused;
  const button = result.value;
  if (!button) return fail("Unknown website", 404);

  const { tipSettings, ...created } = button;
  return ok(
    { button: { ...created, price: Number(button.price), tip: tipSettingsOf(tipSettings, button.currency), recurring: recurringOf(button) } },
    { status: 201 }
  );
}
