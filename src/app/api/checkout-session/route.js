import { prisma } from "@/lib/prisma";
import { getStripe, isStripeConfigured, platformApplicationId } from "@/lib/stripe";
import { feePercentForUser, applicationFee } from "@/lib/fees";
import { PLAN_FIELDS } from "@/lib/plans";
import {
  rateLimit,
  clientIp,
  currentCount,
  networkKey,
  statusClientAllowed,
  statusSiteAllowed,
  tooManyRequests,
} from "@/lib/rate-limit";
import { normaliseOrigin } from "@/lib/origin";
import { domainVerified } from "@/lib/domain-verification";
import { toMinorUnits, fromMinorUnits, MIN_CHARGE_MINOR } from "@/lib/currencies";
import { buyerLegalLinks } from "@/lib/buyer-legal";
import { stripeBranding } from "@/lib/checkout-theme";
import { checkoutIdentityParams } from "@/lib/checkout-identity";
import { askedLocale, buyerLocale, withLocale } from "@/lib/buyer-locale";
import { stripeLocale } from "@/lib/locales";
import { chargesEnabled } from "@/lib/guilds";
import { buyerInvoiceParams, buyerInvoicesFor } from "@/lib/billing-documents";
import { ensurePaymentMethodDomain } from "@/lib/payment-methods";
import { normaliseCode, HOLD_SECONDS } from "@/lib/discounts";
import { normaliseAffiliateCode, pickAttribution } from "@/lib/affiliates";
import { productPageUrl, siteUrl } from "@/lib/product-pages";
import { attachHold, commerceMetadata, dropHold, ensureCoupon, holdUse, quoteCode } from "@/lib/commerce";
import { parseTipAmount, tipSettingsOf } from "@/lib/tip-input";
import { parseSupporter, tipMetadata } from "@/lib/tip-text";
import { STOCK_FIELDS, checkoutQuantity, checkoutRefusal, takeStock } from "@/lib/checkout-stock";
import { attachStockHold, dropStockHold, stockMetadata } from "@/lib/product-stock";
import { subscriptionReturnInfo, websiteSubscriptionCheckoutParams } from "@/lib/website-subscription-checkout";
import { NO_CODES as SUBSCRIPTION_NO_CODES } from "@/lib/website-subscriptions";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (body, status = 200) => Response.json(body, { status, headers: CORS });

export const SITE_CLIENT_LIMIT = 5;
export const SITE_NETWORK_LIMIT = 60;
export const SITE_MAX_CLIENTS = 3000;
export const SELLER_SESSION_LIMIT = 1200;
export const SELLER_NETWORK_LIMIT = 120;
export const CODE_TRY_LIMIT = 20;
// A mobile carrier can put many buyers in one IPv6 /48, and each buyer spends at least two tries (the price preview,
// then the checkout), so the /48 bound only stops a guessing run, not a busy launch.
export const CODE_TRY_NETWORK_LIMIT = 300;
// Uses of a limited code one visitor, and one IPv6 network, may start holding in unpaid checkouts per hold window
// (each checkout closes after about 30 minutes). An IPv4 address is often shared (a carrier, an office, a school), so
// it gets the network allowance.
export const CODE_HOLD_LIMIT = 5;
export const CODE_HOLD_NETWORK_LIMIT = 20;

const CODE_MESSAGES = {
  invalid: "That code is not valid",
  not_started: "That code is not active yet",
  expired: "That code has expired",
  used_up: "That code has been used up",
  product: "That code does not apply to this product",
  currency: "That code does not apply to this product",
  minimum: "This product is already at the lowest price",
};

const codeRefused = (reason) => json({ error: true, code_error: reason, message: CODE_MESSAGES[reason] ?? CODE_MESSAGES.invalid }, 422);

const AFFILIATE_SELECT = { id: true, active: true, commissionPercent: true };

async function findAffiliate(sellerId, code) {
  if (!sellerId || !code) return null;
  return prisma.affiliate.findFirst({ where: { sellerId, code }, select: AFFILIATE_SELECT });
}

async function siteAllows(websiteId, client) {
  const window = { windowMs: 60_000 };
  const own = await rateLimit(`session-site:${websiteId}:${client}`, { ...window, limit: SITE_CLIENT_LIMIT });
  if (!own.ok) return own;
  const network = networkKey(client);
  let returning = own.count !== 1;
  if (network !== client) {
    const shared = await rateLimit(`session-site:${websiteId}:${network}`, { ...window, limit: SITE_NETWORK_LIMIT });
    if (!shared.ok) return shared;
    returning = shared.count !== 1;
  }
  const siteKey = `session-site:${websiteId}`;
  const refusedKey = `session-site-refused:${websiteId}:${network}`;
  if (returning) {
    // The cap is decided on a client's first request of the window: one it refused stays refused until the window
    // ends (a retry is no way around it), and one it let in keeps its reopen.
    if ((await currentCount(siteKey)) > SITE_MAX_CLIENTS && (await currentCount(refusedKey)) > 0) {
      return { ok: false, retryAfter: 60 };
    }
    return own;
  }
  const clients = await rateLimit(siteKey, { ...window, limit: SITE_MAX_CLIENTS });
  if (clients.count === SITE_MAX_CLIENTS + 1) {
    console.error(`checkout sessions for website ${websiteId} hit the safety cap of ${SITE_MAX_CLIENTS} clients a minute`);
  }
  if (!clients.ok) await rateLimit(refusedKey, { ...window, limit: Number.MAX_SAFE_INTEGER });
  return clients;
}

async function sellerAllows(sellerAccount, client) {
  const window = { windowMs: 60_000 };
  const share = await rateLimit(`session-seller:${sellerAccount}:${networkKey(client)}`, { ...window, limit: SELLER_NETWORK_LIMIT });
  if (!share.ok) return share;
  const seller = await rateLimit(`session-seller:${sellerAccount}`, { ...window, limit: SELLER_SESSION_LIMIT });
  if (seller.count === SELLER_SESSION_LIMIT + 1) {
    console.error(`checkout sessions for seller ${sellerAccount} passed ${SELLER_SESSION_LIMIT} a minute`);
  }
  return share;
}

// Redirect based payment methods (bank pages) send the buyer back here whether or not they paid, so the
// embed script checks the session before trusting quickpay=paid.
function paidReturnUrl(destination) {
  const url = new URL(destination);
  const hash = url.hash;
  url.hash = "";
  url.searchParams.delete("quickpay_session");
  url.searchParams.set("quickpay", "paid");
  return `${url.toString()}&quickpay_session={CHECKOUT_SESSION_ID}${hash}`;
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(request) {
  const client = clientIp(request);
  const limit = await rateLimit(`session:${client}`, { limit: 10, windowMs: 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter, CORS);

  if (!isStripeConfigured() || !platformApplicationId()) {
    return json({ error: true, message: "Payments are not configured" }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: true, message: "Body must be JSON" }, 400);
  }

  const { website_id: websiteId, button_id: buttonId, return_url: returnUrl, dry_run: dryRun } = body ?? {};
  const typedCode = normaliseCode(body?.code);
  const refCode = normaliseAffiliateCode(body?.ref);
  const refAt = Number.isFinite(Number(body?.ref_at)) ? Number(body.ref_at) : null;
  if (
    typeof websiteId !== "string" ||
    typeof buttonId !== "string" ||
    !websiteId ||
    !buttonId ||
    (returnUrl !== undefined && returnUrl !== null && typeof returnUrl !== "string")
  ) {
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
      interval: true,
      trialDays: true,
      redirectUrl: true,
      pageEnabled: true,
      pageSlug: true,
      locale: true,
      ...STOCK_FIELDS,
      website: {
        select: {
          domain: true,
          redirectUrl: true,
          checkoutTheme: true,
          checkoutDisplayName: true,
          checkoutLogoUrl: true,
          checkoutIconUrl: true,
          checkoutMessage: true,
          locale: true,
          linkOnly: true,
          domainVerifiedAt: true,
          owner: {
            select: { id: true, stripeAccountId: true, ...PLAN_FIELDS, feePercentOverride: true, deletedAt: true, affiliateCookieDays: true },
          },
        },
      },
    },
  });

  if (!button) return json({ error: true, message: "Unknown button" }, 404);
  // Switched off, not yet on sale or no longer on sale: no new checkout, whichever mode it would open in.
  const refusal = checkoutRefusal(button);
  if (refusal) return json({ error: true, message: refusal.message, availability: refusal.availability }, 409);

  const siteLimit = await siteAllows(websiteId, client);
  if (!siteLimit.ok) return tooManyRequests(siteLimit.retryAfter, CORS);

  const sellerAccount = button.website.owner.stripeAccountId;
  if (!sellerAccount || button.website.owner.deletedAt || !(await chargesEnabled(sellerAccount))) {
    return json({ error: true, message: "This website cannot take payments yet" }, 409);
  }

  // A recurring product bills its fixed price every month or year; pay what you want never applies to it.
  const recurring = button.interval === "month" || button.interval === "year";
  const tipSettings = recurring ? null : tipSettingsOf(button.tipSettings, button.currency);
  let amount = toMinorUnits(button.price, button.currency);
  let supporter = null;
  if (tipSettings) {
    const picked = parseTipAmount(body.amount, tipSettings, button.currency);
    if (picked.error) return json({ error: true, message: picked.error, field: "amount" }, 422);
    const parsed = parseSupporter({ name: body.tip_name, message: body.tip_message });
    if (parsed.error) return json({ error: true, message: parsed.error, field: "supporter" }, 422);
    amount = picked.minor;
    supporter = parsed.value;
  }
  if (amount < MIN_CHARGE_MINOR) {
    const floor = fromMinorUnits(MIN_CHARGE_MINOR, button.currency);
    return json({ error: true, message: `Minimum order value is ${floor} ${button.currency}` }, 422);
  }
  // A subscription bills one unit every period and does not track stock: Stripe, not a hold, decides when it ends.
  const quantity = recurring ? { value: 1 } : checkoutQuantity(body.quantity, button, amount);
  if (quantity.error) return json({ error: true, message: quantity.error, field: "quantity" }, 422);
  // Discounts, fees and the price preview work on the whole order: the unit price times the quantity.
  const list = amount * quantity.value;

  const sellerLimit = await sellerAllows(sellerAccount, client);
  if (!sellerLimit.ok) return tooManyRequests(sellerLimit.retryAfter, CORS);

  const page = typeof body?.page === "string" && button.pageEnabled && button.pageSlug && body.page === button.pageSlug ? button.pageSlug : null;
  // On its product page a buyer may read, and so pay, in another language than the seller picked. The page sends it
  // as `lang`, and the way back from a bank page keeps it.
  const asked = page ? askedLocale(body) : null;
  const locale = buyerLocale(button, asked);
  if (button.website.linkOnly && !page) {
    return json({ error: true, message: "This product is sold on its product page" }, 409);
  }
  // Buttons on the seller's own site sell only once the site proved its domain; its product pages never depend on it.
  if (!page && !domainVerified(button.website)) {
    return json({ error: true, message: "This website has not verified its domain yet" }, 409);
  }

  const owner = button.website.owner;
  if (recurring && typedCode) return json({ error: true, code_error: "subscription", message: SUBSCRIPTION_NO_CODES }, 422);
  let discount = null;
  let typedAffiliate = null;
  if (typedCode && !tipSettings) {
    const tries = await rateLimit(`code-try:${websiteId}:${client}`, { limit: CODE_TRY_LIMIT, windowMs: 60 * 60_000 });
    if (!tries.ok) return tooManyRequests(tries.retryAfter, CORS);
    if (networkKey(client) !== client) {
      const network = await rateLimit(`code-try-net:${websiteId}:${networkKey(client)}`, { limit: CODE_TRY_NETWORK_LIMIT, windowMs: 60 * 60_000 });
      if (!network.ok) return tooManyRequests(network.retryAfter, CORS);
    }
    const [code, affiliate] = await Promise.all([
      prisma.discountCode.findFirst({
        where: { websiteId, code: typedCode },
        select: { id: true, code: true, active: true, kind: true, percentOff: true, amountOff: true, currency: true, startsAt: true, expiresAt: true, productIds: true, maxUses: true, usedCount: true },
      }),
      findAffiliate(owner.id, typedCode),
    ]);
    if (code) {
      const quote = await quoteCode(prisma, code, { productId: button.id, amountMinor: list, currency: button.currency });
      if (!quote.ok) return codeRefused(quote.reason);
      discount = { code, ...quote, listMinor: list };
    } else if (!affiliate?.active) {
      return codeRefused("invalid");
    }
    typedAffiliate = affiliate;
  }
  const linked = refCode && refCode !== typedCode && !recurring ? await findAffiliate(owner.id, refCode) : null;
  const attribution = pickAttribution({
    typed: typedAffiliate,
    linked,
    linkedAt: refAt,
    days: owner.affiliateCookieDays ?? 30,
  });
  const total = discount ? discount.totalMinor : list;

  const siteOrigin = page ? normaliseOrigin(siteUrl()) : normaliseOrigin(button.website.domain);
  const onSite = (value) => {
    if (typeof value !== "string" || !value) return null;
    try {
      const candidate = new URL(value);
      return candidate.origin === siteOrigin ? candidate.toString() : null;
    } catch {
      return null;
    }
  };
  const destination = page
    ? withLocale(productPageUrl(siteUrl(), page), asked)
    : onSite(returnUrl) || onSite(button.redirectUrl) || onSite(button.website.redirectUrl) || siteOrigin;
  const pricing = !discount && attribution?.source !== "code" ? null : {
    currency: button.currency,
    list: fromMinorUnits(list, button.currency),
    total: fromMinorUnits(total, button.currency),
    discount: discount ? { code: discount.code.code, amount: fromMinorUnits(discount.discountMinor, button.currency) } : null,
    referral: attribution?.source === "code" ? { code: typedCode } : null,
  };

  // Test pages inside quickpay stop here: every check above ran, but no Stripe session is created.
  if (dryRun === true) {
    const legal = buyerLegalLinks(undefined, locale);
    return json({ error: false, dry_run: true, ...(pricing ? { pricing } : {}), ...(legal ? { legal } : {}) });
  }

  let hold = null;
  if (discount && discount.code.maxUses !== null && discount.code.maxUses !== undefined) {
    // Holding a use is free until the buyer pays, so one visitor cannot reserve a limited promotion for everyone else.
    const windowMs = HOLD_SECONDS * 1000;
    const ipv6 = networkKey(client) !== client;
    for (const [key, limit] of [
      ...(ipv6 ? [[`code-hold:${discount.code.id}:${client}`, CODE_HOLD_LIMIT]] : []),
      [`code-hold-net:${discount.code.id}:${networkKey(client)}`, CODE_HOLD_NETWORK_LIMIT],
    ]) {
      const holds = await rateLimit(key, { limit, windowMs });
      if (!holds.ok) return tooManyRequests(holds.retryAfter, CORS);
    }
    const held = await holdUse(prisma, discount.code, { productId: button.id, amountMinor: list, currency: button.currency });
    if (!held.hold) return codeRefused(held.quote.reason);
    hold = held.hold;
  }

  // Units are held last, after every other check, so a refused checkout never holds stock.
  const stock = recurring ? { hold: null } : await takeStock(prisma, button, quantity.value, client, { rateLimit, networkKey });
  if (!stock.hold && (stock.soldOut || stock.retryAfter)) {
    if (hold) await dropHold(prisma, hold).catch(() => {});
    if (stock.retryAfter) return tooManyRequests(stock.retryAfter, CORS);
    return json({ error: true, message: "This product is sold out", availability: "sold_out" }, 409);
  }
  const stockHold = stock.hold ?? null;

  const [invoices] = await Promise.all([
    buyerInvoicesFor(getStripe(), sellerAccount),
    ensurePaymentMethodDomain(getStripe(), sellerAccount, siteOrigin),
  ]);

  try {
    const coupon = discount
      ? await ensureCoupon(getStripe(), sellerAccount, {
          codeId: discount.code.id,
          code: discount.code.code,
          currency: button.currency,
          discountMinor: discount.discountMinor,
        })
      : null;
    const params = recurring
      ? await websiteSubscriptionCheckoutParams({
          stripe: getStripe(),
          button,
          websiteId,
          owner: button.website.owner,
          account: sellerAccount,
          invoices,
          page,
          returnUrl: paidReturnUrl(destination),
          locale,
        })
      : {
        ui_mode: "embedded_page",
        mode: "payment",
        locale: stripeLocale(locale),
        line_items: [
          {
            quantity: quantity.value,
            price_data: {
              currency: button.currency.toLowerCase(),
              unit_amount: amount,
              product_data: { name: button.name },
            },
          },
        ],
        ...(coupon ? { discounts: [{ coupon }] } : {}),
        payment_intent_data: {
          application_fee_amount: applicationFee(total, feePercentForUser(button.website.owner)),
        },
        ...buyerInvoiceParams(invoices, { website_id: websiteId, button_id: button.id }),
        metadata: {
          website_id: websiteId,
          button_id: button.id,
          button_name: button.name,
          ...commerceMetadata({ discount, attribution, page }),
          ...(supporter ? tipMetadata(supporter) : {}),
          ...stockMetadata({ quantity: quantity.value, held: Boolean(stockHold) }),
        },
        ...(hold || stockHold ? { expires_at: Math.floor(Date.now() / 1000) + HOLD_SECONDS } : {}),
        return_url: paidReturnUrl(destination),
      };
    // Theme colours for every plan, plus the website's own name, logo, icon and note where the plan has them.
    const identity = checkoutIdentityParams(button.website, button.website.owner);
    const themed = { ...(stripeBranding(button.website.checkoutTheme) ?? {}), ...identity.branding };
    const branding = Object.keys(themed).length ? themed : null;
    const styled = { ...params };
    if (branding) styled.branding_settings = branding;
    if (identity.customText) styled.custom_text = { ...(params.custom_text ?? {}), ...identity.customText };
    let session;
    try {
      session = await getStripe().checkout.sessions.create(styled, { stripeAccount: sellerAccount });
    } catch (error) {
      // An image Stripe cannot fetch or a value it refuses never blocks the sale: retry plain.
      const param = String(error?.param ?? "");
      const cosmetic = param.startsWith("branding_settings") || (identity.customText && param.startsWith("custom_text"));
      if (!(branding || identity.customText) || error?.type !== "StripeInvalidRequestError" || !cosmetic) throw error;
      console.error("checkout branding refused, retrying without it:", error?.code ?? null, error?.param ?? null);
      session = await getStripe().checkout.sessions.create(params, { stripeAccount: sellerAccount });
    }
    if (hold) await attachHold(prisma, hold, session.id);
    if (stockHold) await attachStockHold(prisma, stockHold, session.id);

    const legal = buyerLegalLinks(undefined, locale);
    return json({
      error: false,
      client_secret: session.client_secret,
      publishable_key: process.env.STRIPE_PUBLISHABLE_KEY ?? null,
      stripe_account: sellerAccount,
      ...(pricing ? { pricing } : {}),
      ...(legal ? { legal } : {}),
    });
  } catch (error) {
    if (hold) await dropHold(prisma, hold).catch(() => {});
    if (stockHold) await dropStockHold(prisma, stockHold).catch(() => {});
    console.error("checkout session failed:", error);
    return json({ error: true, message: "Could not start checkout" }, 502);
  }
}

const SESSION_ID = /^cs_(?:test|live)_[A-Za-z0-9]{8,200}$/;
const STATUS_CALL = { timeout: 5_000, maxNetworkRetries: 1 };
const unknownCheckout = () => json({ error: true, message: "Unknown checkout" }, 404);

// Answers whether a checkout the buyer just came back from was paid. Only the status leaves this route.
export async function GET(request) {
  const limit = await statusClientAllowed(clientIp(request));
  if (!limit.ok) return tooManyRequests(limit.retryAfter, CORS);
  if (!isStripeConfigured()) return json({ error: true, message: "Payments are not configured" }, 503);

  const params = new URL(request.url).searchParams;
  const websiteId = params.get("website_id");
  const sessionId = params.get("session_id");
  if (!websiteId || !sessionId || !SESSION_ID.test(sessionId)) {
    return json({ error: true, message: "website_id and session_id are required" }, 400);
  }

  const website = await prisma.website.findUnique({
    where: { id: websiteId },
    select: { owner: { select: { stripeAccountId: true } } },
  });
  const account = website?.owner?.stripeAccountId;
  if (!account) return unknownCheckout();
  const site = await statusSiteAllowed(websiteId);
  if (!site.ok) return tooManyRequests(site.retryAfter, CORS);

  let session;
  try {
    session = await getStripe().checkout.sessions.retrieve(sessionId, {}, { stripeAccount: account, ...STATUS_CALL });
  } catch (error) {
    if (error?.statusCode === 404 || error?.code === "resource_missing") return unknownCheckout();
    console.error("checkout status failed:", error?.code ?? error?.message ?? error);
    return json({ error: true, message: "Could not check the checkout" }, 502);
  }
  if (session?.metadata?.website_id !== websiteId) return unknownCheckout();

  return json({
    error: false,
    status: session.status,
    payment_status: session.payment_status,
    button_id: session.metadata?.button_id ?? null,
    ...(session.status === "complete" ? await subscriptionReturnInfo(session, account) : {}),
  });
}
