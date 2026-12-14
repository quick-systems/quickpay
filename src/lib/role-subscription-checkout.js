import { prisma } from "@/lib/prisma";
import { getBaseUrl, getStripe } from "@/lib/stripe";
import { feePercentForUser } from "@/lib/fees";
import { PLAN_FIELDS } from "@/lib/plans";
import { notifyGuild } from "@/lib/notify";
import { createPayLink, markCheckout, newPayLinkId } from "@/lib/pay-link";
import { MIN_CHARGE_MINOR, toMinorUnits } from "@/lib/currencies";
import { guildSellerState } from "@/lib/guilds";
import { rateLimit } from "@/lib/rate-limit";
import { buyerLegalLinks } from "@/lib/buyer-legal";
import { isLocale, stripeLocale } from "@/lib/locales";
import { buyerInvoicesFor } from "@/lib/billing-documents";
import {
  BILLING_STATUSES,
  ROLE_SUBSCRIPTION,
  intervalOf,
  priceLookupKey,
  productPrice,
  stripeProductId,
} from "@/lib/role-subscriptions";

const STRIPE_CALL = { timeout: 8_000, maxNetworkRetries: 1 };

const idOf = (value) => (typeof value === "string" ? value : value?.id ?? null);

const OWNER_SELECT = {
  id: true,
  stripeAccountId: true,
  ...PLAN_FIELDS,
  feePercentOverride: true,
  deletedAt: true,
  deletionRequestedAt: true,
};

const SELLER_MESSAGES = {
  no_owner: "This server's shop is not linked to a seller account yet.",
  no_stripe: "This server's seller has not connected Stripe yet.",
  stripe_incomplete: "This server's seller still has to finish Stripe setup.",
};

export const ALREADY_SUBSCRIBED = "You already have this subscription. Use /subscriptions to manage it.";
export const NO_CODES = "Discount codes do not apply to subscriptions.";

const answer = (status, body) => Response.json(status === 200 ? { error: false, ...body } : { error: true, ...body }, { status });

// The product and its prices live on the seller's own Stripe account, where the subscription is created.
async function stripeProduct(stripe, product, options) {
  const id = stripeProductId(product);
  const fields = { name: product.name, metadata: { quickpay: ROLE_SUBSCRIPTION, product_id: product.id, guild_id: product.guildId } };
  let current = null;
  try {
    current = await stripe.products.retrieve(id, {}, options);
  } catch (error) {
    if (error?.code !== "resource_missing" && error?.statusCode !== 404) throw error;
  }
  if (!current) {
    return stripe.products.create(
      { id, ...fields, ...(product.description ? { description: product.description } : {}) },
      { ...options, idempotencyKey: `role-subscription-product:${id}` }
    );
  }
  const description = product.description ?? "";
  if (current.name !== product.name || (current.description ?? "") !== description || current.active === false) {
    return stripe.products.update(id, { ...fields, description, active: true }, options);
  }
  return current;
}

export async function stripePriceFor(stripe, product, interval, options) {
  const lookupKey = priceLookupKey(product, interval);
  const productObject = await stripeProduct(stripe, product, options);
  const found = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 }, options);
  const existing = found?.data?.[0];
  if (existing?.id && idOf(existing.product) === productObject.id) return existing.id;
  const price = await stripe.prices.create(
    {
      product: productObject.id,
      currency: product.currency.toLowerCase(),
      unit_amount: toMinorUnits(productPrice(product, interval), product.currency),
      recurring: { interval: intervalOf(interval) },
      lookup_key: lookupKey,
      transfer_lookup_key: true,
      metadata: { quickpay: ROLE_SUBSCRIPTION, product_id: product.id },
    },
    options
  );
  return price.id;
}

const sameSeller = (a, b) =>
  Boolean(a && b) && !a.deletedAt && !a.deletionRequestedAt && a.id === b.id && a.stripeAccountId === b.stripeAccountId;

async function closeOpenCheckouts(where, account, db) {
  const links = await db.payLink.findMany({
    where: { ...where, status: { in: ["PENDING", "CANCELED"] }, expiresAt: { gt: new Date() } },
    select: { id: true, sessionId: true },
  });
  const stripe = getStripe();
  for (const link of links) {
    let session = null;
    try {
      session = await stripe.checkout.sessions.expire(link.sessionId, {}, { stripeAccount: account, ...STRIPE_CALL });
    } catch {
      session = await stripe.checkout.sessions.retrieve(link.sessionId, {}, { stripeAccount: account, ...STRIPE_CALL }).catch(() => null);
    }
    if (session?.status === "complete") return "paid";
    if (session?.status !== "expired") return "open";
    await markCheckout({ id: link.id }, "EXPIRED", db);
  }
  return "closed";
}

// Starts a Stripe Checkout in subscription mode on the seller's connected account for a /buy pick.
export async function startRoleSubscriptionCheckout({ guildId, productId, interval: rawInterval, buyerId, buyer, code }) {
  if (code) return answer(422, { message: NO_CODES });
  if (!buyerId) return answer(422, { message: "Could not identify your Discord account." });
  const interval = intervalOf(rawInterval);

  const product = await prisma.roleSubscriptionProduct.findFirst({
    where: { id: productId, guildId },
    select: {
      id: true,
      guildId: true,
      name: true,
      description: true,
      monthlyPrice: true,
      yearlyPrice: true,
      currency: true,
      grantRoleId: true,
      active: true,
      guild: { select: { id: true, locale: true, owner: { select: OWNER_SELECT } } },
    },
  });
  if (!product) return answer(404, { message: "Unknown product" });
  if (!product.active) return answer(409, { message: "This product is not on sale right now." });
  if (interval === "year" && product.yearlyPrice == null) {
    return answer(409, { message: "This product changed just now. Run the command again." });
  }

  const owner = product.guild.owner;
  const sellerState = await guildSellerState(owner);
  if (sellerState !== "ready") {
    return answer(409, { message: SELLER_MESSAGES[sellerState] ?? "This server cannot take payments yet", reason: sellerState });
  }
  if (toMinorUnits(productPrice(product, interval), product.currency) < MIN_CHARGE_MINOR) {
    return answer(409, { message: "This product is not on sale right now." });
  }

  const limited = await rateLimit(`bot-checkout:${guildId}:${buyerId}`, { limit: 5, windowMs: 60_000 });
  if (!limited.ok) return answer(429, { message: "You are starting checkouts too quickly. Try again in a minute." });

  try {
    return await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bot-checkout:${guildId}:${buyerId}`}))`;
        return await openCheckout({ product, interval, owner, buyerId, buyer }, tx);
      },
      { maxWait: 10_000, timeout: 55_000 }
    );
  } catch (error) {
    console.error("role subscription checkout failed:", error);
    return answer(502, { message: "Could not start checkout" });
  }
}

async function openCheckout({ product, interval, owner, buyerId, buyer }, db) {
  const current = await db.guild.findUnique({ where: { id: product.guild.id }, select: { owner: { select: OWNER_SELECT } } });
  if (!sameSeller(current?.owner, owner)) {
    return answer(409, { message: "This server's payments changed just now. Run the command again." });
  }
  const account = owner.stripeAccountId;

  const live = await db.roleSubscription.findFirst({
    where: { productId: product.id, discordUserId: buyerId, status: { in: BILLING_STATUSES } },
    select: { id: true },
  });
  if (live) return answer(409, { message: ALREADY_SUBSCRIBED });

  const open = await closeOpenCheckouts({ productId: product.id, discordUserId: buyerId }, account, db);
  if (open === "paid") return answer(409, { message: ALREADY_SUBSCRIBED });
  if (open === "open") return answer(503, { message: "Could not start checkout" });

  const stripe = getStripe();
  const options = { stripeAccount: account, ...STRIPE_CALL };
  const price = await stripePriceFor(stripe, product, interval, options);
  const returning = await db.roleSubscription.findFirst({
    where: { stripeAccountId: account, discordUserId: buyerId, stripeCustomerId: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { stripeCustomerId: true },
  });
  const invoices = await buyerInvoicesFor(stripe, account);
  const fee = Math.round(feePercentForUser(owner) * 100) / 100;
  const payLinkId = newPayLinkId();
  const locale = product.guild.locale;
  const base = getBaseUrl();
  const metadata = {
    quickpay: ROLE_SUBSCRIPTION,
    guild_id: product.guild.id,
    product_id: product.id,
    product_name: product.name.slice(0, 80),
    role_id: product.grantRoleId,
    discord_user_id: buyerId,
    seller_id: owner.id,
    pay_link_id: payLinkId,
    interval,
  };

  const session = await stripe.checkout.sessions.create(
    {
      mode: "subscription",
      locale: stripeLocale(locale),
      line_items: [{ price, quantity: 1 }],
      subscription_data: { ...(fee > 0 ? { application_fee_percent: fee } : {}), metadata },
      ...(returning?.stripeCustomerId
        ? { customer: returning.stripeCustomerId, ...(invoices ? { customer_update: { name: "auto", address: "auto" } } : {}) }
        : {}),
      ...(invoices ? { tax_id_collection: { enabled: true }, billing_address_collection: "required" } : {}),
      metadata,
      success_url: `${base}/paid?guild=${product.guild.id}${isLocale(locale) && locale !== "en" ? `&lang=${locale}` : ""}`,
      cancel_url: `${base}/pay/${payLinkId}/canceled`,
    },
    options
  );

  const url = await createPayLink({
    id: payLinkId,
    url: session.url,
    sessionId: session.id,
    guildId: product.guild.id,
    discordUserId: buyerId,
    productName: product.name,
    productId: product.id,
    sellerId: owner.id,
    expiresAt: session.expires_at,
    db,
  });

  notifyGuild(product.guild.id, "checkoutStarted", {
    title: "Checkout started",
    description: `${buyer || "Someone"} started a ${interval === "year" ? "yearly" : "monthly"} subscription checkout for **${product.name}**.`,
    color: "info",
  });

  const legal = buyerLegalLinks(undefined, locale);
  return answer(200, { url, pay_link_id: payLinkId, ...(legal ? { legal } : {}) });
}
