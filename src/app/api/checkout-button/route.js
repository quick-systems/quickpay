import { prisma } from "@/lib/prisma";
import { domainVerified } from "@/lib/domain-verification";
import { rateLimit, clientIp, tooManyRequests } from "@/lib/rate-limit";
import { publicCheckoutTheme } from "@/lib/checkout-theme";
import { normaliseLocale } from "@/lib/locales";
import { payText, popupLabels } from "@/lib/pay-i18n";
import { chargesEnabled } from "@/lib/guilds";
import { normaliseAffiliateCode } from "@/lib/affiliates";
import { countAffiliateVisitSafely } from "@/lib/affiliate-visits";
import { publicTipSettings, tipSettingsOf } from "@/lib/tip-input";
import { tipPopupLabels } from "@/lib/tip-i18n";
import { productPopupLabels } from "@/lib/product-i18n";
import { publicAvailability } from "@/lib/product-availability";
import { STOCK_FIELDS } from "@/lib/checkout-stock";
import { recurringOf } from "@/lib/website-subscriptions";
import { subscriptionPopupLabels } from "@/lib/subscription-i18n";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (body, status = 200) =>
  Response.json(body, { status, headers: CORS });

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function GET(request) {
  const limit = await rateLimit(`button:${clientIp(request)}`, { limit: 60, windowMs: 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter, CORS);

  const params = request.nextUrl.searchParams;
  const websiteId = params.get("website_id");
  const buttonId = params.get("button_id");

  if (!websiteId || !buttonId) {
    return json({ error: true, message: "website_id and button_id are required" }, 400);
  }

  const button = await prisma.checkoutButton.findFirst({
    where: { id: buttonId, websiteId },
    select: {
      id: true,
      name: true,
      price: true,
      currency: true,
      tipSettings: true,
      ...STOCK_FIELDS,
      interval: true,
      trialDays: true,
      website: {
        select: {
          checkoutTheme: true,
          locale: true,
          linkOnly: true,
          domainVerifiedAt: true,
          owner: { select: { id: true, stripeAccountId: true, deletedAt: true, affiliateCookieDays: true } },
        },
      },
    },
  });

  // A deleted seller's buttons are gone: nothing about them (name, price, branding, referrals) is served any more, and
  // no visits are counted for them. The embed removes a button it cannot load.
  if (!button || !button.website.owner || button.website.owner.deletedAt) return json({ error: true, message: "Unknown button" }, 404);

  const owner = button.website.owner;
  const ref = normaliseAffiliateCode(params.get("ref"));
  const [sellable, codes, referral, availability] = await Promise.all([
    // A button sells only on a verified domain and with Stripe ready; otherwise the embed shows it as unavailable.
    (async () => domainVerified(button.website) && Boolean(owner.stripeAccountId) && (await chargesEnabled(owner.stripeAccountId)))(),
    acceptsCodes(websiteId, owner.id),
    ref && owner.id ? prisma.affiliate.findFirst({ where: { sellerId: owner.id, code: ref, active: true }, select: { id: true, code: true } }) : null,
    publicAvailability(button),
  ]);
  // The embed sends ref only when the page was opened from a referral link, so this is a link visit.
  if (referral?.id) await countAffiliateVisitSafely({ affiliateId: referral.id, sellerId: owner.id, client: clientIp(request) });
  const recurring = recurringOf(button);
  const tip = recurring ? null : publicTipSettings(tipSettingsOf(button.tipSettings, button.currency));

  return json({
    error: false,
    button: {
      id: button.id,
      name: button.name,
      price: Number(button.price),
      currency: button.currency,
      sellable,
      ...availability,
      ...(tip ? { tip } : {}),
      ...(recurring ? { interval: recurring.interval, trial_days: recurring.trialDays } : {}),
    },
    // Codes never apply to tips or subscriptions, so the popup does not offer them.
    codes: tip || recurring ? false : codes,
    ...(referral ? { referral: { code: referral.code, days: owner.affiliateCookieDays ?? 30 } } : {}),
    theme: publicCheckoutTheme(button.website.checkoutTheme),
    locale: normaliseLocale(button.website.locale),
    labels: {
      ...(tip
        ? { ...popupLabels(button.website.locale), ...tipPopupLabels(button.website.locale), tipContinue: payText(button.website.locale, "continueToPayment") }
        : recurring
          ? { ...popupLabels(button.website.locale), ...subscriptionPopupLabels(button.website.locale, recurring.trialDays) }
          : popupLabels(button.website.locale)),
      ...productPopupLabels(button.website.locale),
    },
  });
}

// The popup only offers a code field when a code could do something.
async function acceptsCodes(websiteId, sellerId) {
  if (!sellerId) return false;
  const [code, affiliate] = await Promise.all([
    prisma.discountCode.findFirst({ where: { websiteId, active: true }, select: { id: true } }),
    prisma.affiliate.findFirst({ where: { sellerId, active: true }, select: { id: true } }),
  ]);
  return Boolean(code || affiliate);
}
