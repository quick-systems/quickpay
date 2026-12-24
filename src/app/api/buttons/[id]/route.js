import { Prisma } from "@prisma/client";

import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { buttonCurrency, buttonName, buttonPrice } from "@/lib/button-input";
import { localeInput } from "@/lib/buyer-locale";
import { normaliseOrigin, returnAddress } from "@/lib/origin";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { expireWebsiteCheckouts } from "@/lib/website-checkouts";
import { parseTipSettings, tipSettingsOf } from "@/lib/tip-input";
import { parseRecurringInput, recurringOf } from "@/lib/website-subscriptions";

const CHECKOUT_FIELDS = ["name", "price", "currency", "interval", "trialDays"];
const RECURRING_FIELDS = ["interval", "trialDays", "graceDays"];

// Closes open checkouts so nobody pays an old price or for a deleted button.
async function closeOpenCheckouts(button) {
  const account = button.website?.owner?.stripeAccountId;
  if (!account || !isStripeConfigured()) return 0;
  try {
    const { expired, open } = await expireWebsiteCheckouts(getStripe(), account, { websiteId: button.website.id, buttonId: button.id });
    if (open > 0) console.error(`button ${button.id} changed with ${open} checkout(s) still open`);
    return expired;
  } catch (error) {
    console.error(`could not close the open checkouts of button ${button.id}:`, error?.message || error);
    return 0;
  }
}

/** Loads a button only when it belongs to a website the user owns. */
async function ownedButton(id, userId) {
  return prisma.checkoutButton.findFirst({
    where: { id, website: { ownerId: userId } },
    select: {
      id: true,
      name: true,
      price: true,
      currency: true,
      tipSettings: true,
      interval: true,
      trialDays: true,
      graceDays: true,
      website: { select: { id: true, domain: true, owner: { select: { stripeAccountId: true } } } },
    },
  });
}

export async function PATCH(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const current = await ownedButton(id, workspace.sellerId);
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

  let tipped = Boolean(current.tipSettings);
  if (body?.tip !== undefined || (data.currency !== undefined && current.tipSettings)) {
    const currency = data.currency ?? current.currency;
    const tip = parseTipSettings(body?.tip !== undefined ? body.tip : current.tipSettings, currency);
    if (tip.error) return fail(tip.error);
    data.tipSettings = tip.value ?? Prisma.DbNull;
    if (tip.value) data.price = tip.value.suggested[0] ?? tip.value.min;
    tipped = Boolean(tip.value);
  }

  if ((body?.price !== undefined || data.currency !== undefined) && !tipped) {
    const currency = data.currency ?? current.currency;
    const price = buttonPrice(body?.price !== undefined ? body.price : Number(current.price), currency);
    if (price.error) return fail(price.error);
    data.price = price.value;
  }

  // Recurring is a core feature on every plan. Existing subscribers keep their own price and interval: a change here
  // only reaches new checkouts.
  if (RECURRING_FIELDS.some((key) => body?.[key] !== undefined) || (tipped && current.interval)) {
    const recurring = parseRecurringInput(body ?? {}, { tipped, partial: true, current });
    if (recurring.error) return fail(recurring.error);
    Object.assign(data, recurring.data);
  }

  if (body?.redirectUrl !== undefined) {
    const redirect = returnAddress(body.redirectUrl, normaliseOrigin(current.website?.domain));
    if (redirect.error) return fail(redirect.error);
    data.redirectUrl = redirect.value;
  }

  if (body?.locale !== undefined) {
    const locale = localeInput(body.locale);
    if (locale.error) return fail(locale.error);
    data.locale = locale.value;
  }

  if (Object.keys(data).length === 0) return fail("Nothing to update");

  const button = await prisma.checkoutButton.update({
    where: { id },
    data,
    select: { id: true, name: true, price: true, currency: true, redirectUrl: true, tipSettings: true, interval: true, trialDays: true, graceDays: true, locale: true },
  });

  const changed = CHECKOUT_FIELDS.some((key) => key in data && String(data[key]) !== String(key === "price" ? Number(current.price) : current[key]));
  const closedCheckouts = changed ? await closeOpenCheckouts(current) : 0;

  const { tipSettings, ...saved } = button;
  return ok({ button: { ...saved, price: Number(button.price), tip: tipSettingsOf(tipSettings, button.currency), recurring: recurringOf(button) }, closedCheckouts });
}

export async function DELETE(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const button = await ownedButton(id, workspace.sellerId);
  if (!button) return fail("Unknown button", 404);

  await prisma.checkoutButton.delete({ where: { id } });
  await closeOpenCheckouts(button);
  return ok({ deleted: true });
}
