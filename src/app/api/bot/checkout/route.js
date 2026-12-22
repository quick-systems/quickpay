import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";
import { getStripe, isStripeConfigured, getBaseUrl, platformApplicationId } from "@/lib/stripe";
import { feePercentForUser, applicationFee } from "@/lib/fees";
import { PLAN_FIELDS } from "@/lib/plans";
import { notifyGuild } from "@/lib/notify";
import { createPayLink, markCheckout, newPayLinkId } from "@/lib/pay-link";
import { toMinorUnits, fromMinorUnits, MIN_CHARGE_MINOR } from "@/lib/currencies";
import { guildSellerState } from "@/lib/guilds";
import { reserveCode, releaseCode } from "@/lib/product-codes";
import { rateLimit } from "@/lib/rate-limit";
import { buyerLegalLinks } from "@/lib/buyer-legal";
import { isLocale, stripeLocale } from "@/lib/locales";
import { buyerInvoiceParams, buyerInvoicesFor } from "@/lib/billing-documents";
import { isSubscriptionProductId } from "@/lib/role-subscriptions";
import { startRoleSubscriptionCheckout } from "@/lib/role-subscription-checkout";
import { parseTipAmount, tipSettingsOf } from "@/lib/tip-input";
import { parseSupporter, tipMetadata } from "@/lib/tip-text";
import { applyCode } from "@/lib/discounts";

export const dynamic = "force-dynamic";

const CODE_CHECKOUT_TTL_S = 31 * 60;
const CODE_HOLD_GRACE_MS = 10 * 60 * 1000;
const MAX_OPEN_HOLDS = 3;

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

export async function POST(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }
  if (!isStripeConfigured() || !platformApplicationId()) {
    return Response.json({ error: true, message: "Payments are not configured" }, { status: 503 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: true, message: "Body must be JSON" }, { status: 400 });
  }

  const { guild_id: guildId, product_id: productId, buyer, discord_user_id: discordUserId } = body ?? {};
  let codeInput = typeof body?.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!guildId || !productId) {
    return Response.json({ error: true, message: "guild_id and product_id required" }, { status: 400 });
  }
  if (isSubscriptionProductId(productId)) {
    const buyerId = typeof discordUserId === "string" && /^\d{5,25}$/.test(discordUserId) ? discordUserId : null;
    return startRoleSubscriptionCheckout({ guildId, productId, interval: body?.interval, buyerId, buyer, code: codeInput });
  }

  const product = await prisma.guildProduct.findFirst({
    where: { id: productId, guildId },
    select: {
      id: true,
      name: true,
      price: true,
      currency: true,
      active: true,
      useCodes: true,
      perUserLimit: true,
      tipSettings: true,
      updatedAt: true,
      guild: {
        select: {
          id: true,
          name: true,
          locale: true,
          owner: { select: OWNER_SELECT },
        },
      },
    },
  });

  if (!product) return Response.json({ error: true, message: "Unknown product" }, { status: 404 });
  if (!product.active) {
    return Response.json({ error: true, message: "This product is not on sale right now." }, { status: 409 });
  }

  const sellerState = await guildSellerState(product.guild.owner);
  if (sellerState !== "ready") {
    return Response.json(
      { error: true, message: SELLER_MESSAGES[sellerState] ?? "This server cannot take payments yet", reason: sellerState },
      { status: 409 }
    );
  }
  const buyerId = typeof discordUserId === "string" && /^\d{5,25}$/.test(discordUserId) ? discordUserId : null;

  if ((product.useCodes || product.perUserLimit != null) && !buyerId) {
    return Response.json({ error: true, message: "Could not identify your Discord account." }, { status: 422 });
  }

  if (buyerId) {
    const limited = await rateLimit(`bot-checkout:${guildId}:${buyerId}`, { limit: 5, windowMs: 60_000 });
    if (!limited.ok) {
      return Response.json(
        { error: true, message: "You are starting checkouts too quickly. Try again in a minute." },
        { status: 429 }
      );
    }
  }

  const tipSettings = tipSettingsOf(product.tipSettings, product.currency);
  let fullAmount = toMinorUnits(product.price, product.currency);
  let supporter = null;
  if (tipSettings) {
    const picked = parseTipAmount(body.amount, tipSettings, product.currency);
    if (picked.error) return Response.json({ error: true, message: picked.error }, { status: 422 });
    const parsed = parseSupporter({ name: body.tip_name, message: body.tip_message });
    if (parsed.error) return Response.json({ error: true, message: parsed.error }, { status: 422 });
    fullAmount = picked.minor;
    supporter = parsed.value;
    codeInput = "";
  }
  if (fullAmount < MIN_CHARGE_MINOR) {
    const floor = fromMinorUnits(MIN_CHARGE_MINOR, product.currency);
    return Response.json(
      { error: true, message: `Minimum order value is ${floor} ${product.currency}` },
      { status: 422 }
    );
  }

  const context = { product, buyerId, buyer, codeInput, guildId, fullAmount, supporter };
  if (!buyerId) return startCheckout(context);

  try {
    return await withCheckoutSlot(() =>
      prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bot-checkout:${guildId}:${buyerId}`}))`;
          return startCheckout(context);
        },
        { maxWait: 10_000, timeout: 55_000 }
      )
    );
  } catch (error) {
    console.error("bot checkout failed:", error);
    return Response.json({ error: true, message: "Could not start checkout" }, { status: 503 });
  }
}

// What the bot shows when a code does not apply. The bot prints `message` as it is; `code_error` is an extra field for
// newer bot versions, so older ones keep working unchanged.
const CODE_MESSAGES = {
  invalid: "That code is not valid.",
  not_started: "That code is not active yet.",
  expired: "That code has expired.",
  used_up: "That code has been used up.",
  product: "That code does not apply to this product.",
  currency: "That code does not apply to this product.",
  minimum: "This product is already at the lowest price.",
};

const codeRefused = (reason) =>
  Response.json({ error: true, message: CODE_MESSAGES[reason] ?? CODE_MESSAGES.invalid, code_error: reason }, { status: 422 });

const DISCOUNT_SELECT = { id: true, active: true, kind: true, percentOff: true, amountOff: true, currency: true, startsAt: true, expiresAt: true, productIds: true, maxUses: true, usedCount: true };

const discountLabel = (code) => (code.kind === "amount" ? `-${Number(code.amountOff).toFixed(2)} ${code.currency}` : `-${code.percentOff}%`);

const OWNER_CHANGED = "This server's payments changed just now. Run the command again.";

const ownerChanged = () => Response.json({ error: true, message: OWNER_CHANGED }, { status: 409 });

const PRODUCT_CHANGED = "This product changed just now. Run the command again.";

const stamp = (value) => (typeof value?.getTime === "function" ? value.getTime() : value ?? null);

async function productUnchanged(product, db) {
  const current = await db.guildProduct.findFirst({
    where: { id: product.id, guildId: product.guild.id },
    select: { active: true, price: true, currency: true, updatedAt: true },
  });
  return (
    Boolean(current?.active) &&
    String(current.price) === String(product.price) &&
    current.currency === product.currency &&
    stamp(current.updatedAt) === stamp(product.updatedAt)
  );
}


async function currentOwner(guildId, db) {
  const guild = await db.guild.findUnique({ where: { id: guildId }, select: { owner: { select: OWNER_SELECT } } });
  return guild?.owner ?? null;
}

const sameSeller = (a, b) =>
  Boolean(a && b) && !a.deletedAt && !a.deletionRequestedAt && a.id === b.id && a.stripeAccountId === b.stripeAccountId;

const STALE_GRACE_MS = 60 * 60 * 1000;
const STRIPE_CALL = { timeout: 8_000, maxNetworkRetries: 1 };
const MAX_QUEUED_CHECKOUTS = 100;

const LOCKED_CHECKOUTS = Math.max(1, Math.floor(Math.max(2, Number(globalThis.process?.env?.DATABASE_POOL_MAX) || 10) / 2) - 1);
let lockedCheckouts = 0;
const checkoutQueue = [];

async function withCheckoutSlot(run) {
  if (lockedCheckouts < LOCKED_CHECKOUTS) lockedCheckouts += 1;
  else if (checkoutQueue.length >= MAX_QUEUED_CHECKOUTS) throw new Error("checkout queue full");
  else await new Promise((resolve) => checkoutQueue.push(resolve));
  try {
    return await run();
  } finally {
    const next = checkoutQueue.shift();
    if (next) next();
    else lockedCheckouts -= 1;
  }
}

async function releaseStaleCheckouts(where, now, db) {
  const stale = await db.payLink.findMany({
    where: {
      ...where,
      status: { in: ["PENDING", "CANCELED"] },
      expiresAt: { lte: new Date(now.getTime() - STALE_GRACE_MS) },
    },
    select: { id: true, sessionId: true, sellerId: true },
    take: 3,
  });
  if (!stale.length) return;
  const paid = await db.sale.findMany({
    where: { payLinkId: { in: stale.map((link) => link.id) } },
    select: { payLinkId: true },
  });
  const paidIds = new Set(paid.map((sale) => sale.payLinkId));
  for (const link of stale) {
    if (!paidIds.has(link.id) && link.sessionId && link.sellerId) await expireCheckout(link, null, db);
  }
}

async function openCheckouts(where, now, db) {
  await releaseStaleCheckouts(where, now, db);
  const links = await db.payLink.findMany({
    where: { ...where, status: { in: ["PENDING", "CANCELED"] }, expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
    select: { id: true, sessionId: true, sellerId: true, discountCodeId: true },
  });
  if (!links.length) return links;
  const paid = await db.sale.findMany({
    where: { payLinkId: { in: links.map((link) => link.id) } },
    select: { payLinkId: true },
  });
  const paidIds = new Set(paid.map((sale) => sale.payLinkId));
  return links.filter((link) => !paidIds.has(link.id));
}

async function expireCheckout(link, fallbackAccount, db) {
  let account = fallbackAccount;
  if (link.sellerId) {
    const owner = await db.user.findUnique({ where: { id: link.sellerId }, select: { stripeAccountId: true } });
    if (owner?.stripeAccountId) account = owner.stripeAccountId;
  }
  if (!account) return false;

  const stripe = getStripe();
  try {
    await stripe.checkout.sessions.expire(link.sessionId, {}, { stripeAccount: account, ...STRIPE_CALL });
  } catch (error) {
    const session = await stripe.checkout.sessions
      .retrieve(link.sessionId, {}, { stripeAccount: account, ...STRIPE_CALL })
      .catch(() => null);
    if (session?.status !== "expired") {
      console.error(`could not expire checkout ${link.id}:`, error?.message || error);
      return false;
    }
  }
  await markCheckout({ id: link.id }, "EXPIRED", db);
  return true;
}

async function startCheckout({ product, buyerId, buyer, codeInput, guildId, fullAmount, supporter = null }, db = prisma) {
  const owner = await currentOwner(product.guild.id, db);
  if (!sameSeller(owner, product.guild.owner)) return ownerChanged();
  const seller = owner.stripeAccountId;
  const sellerId = owner.id;
  const base = getBaseUrl();
  const now = new Date();

  let discount = null;
  let quote = null;
  if (codeInput) {
    discount = await db.discountCode.findFirst({
      where: { guildId, code: codeInput, active: true },
      select: DISCOUNT_SELECT,
    });
    if (!discount) return codeRefused("invalid");
    // The same rules as website codes: start date, last day, products, currency and the 2.00 minimum. Uses are
    // counted in usedCount as soon as a checkout starts (and given back when it closes unpaid), so nothing is held apart.
    quote = applyCode({ ...discount, active: true }, { productId: product.id, amountMinor: fullAmount, currency: product.currency, held: 0, now });
    if (!quote.ok) return codeRefused(quote.reason);
  }

  let owned = 0;
  if (buyerId) {
    if (product.perUserLimit != null) {
      owned = await db.sale.count({
        where: { productId: product.id, discordUserId: buyerId, refundedAt: null },
      });
      if (owned >= product.perUserLimit) return limitReached(product.perUserLimit);
    }

    const open = await openCheckouts({ productId: product.id, discordUserId: buyerId }, now, db);
    const reusable = supporter
      ? null
      : open.find((link) => (link.discountCodeId ?? null) === (discount?.id ?? null) && (!link.sellerId || link.sellerId === sellerId));
    if (reusable) {
      return Response.json({ error: false, url: `${base}/pay/${reusable.id}`, pay_link_id: reusable.id, ...legalField(product.guild.locale) });
    }
    for (const link of open) {
      if (!(await expireCheckout(link, seller, db))) owned += 1;
    }
    if (product.perUserLimit != null && owned >= product.perUserLimit) return limitReached(product.perUserLimit);

    if (product.useCodes) {
      const holds = await openCheckouts({ guildId, discordUserId: buyerId, codeId: { not: null } }, now, db);
      if (holds.length >= MAX_OPEN_HOLDS) {
        return Response.json(
          {
            error: true,
            message: "You have too many unpaid checkouts open. Pay for one or wait for it to expire, then try again.",
          },
          { status: 409 }
        );
      }
    }
  }

  let amount = fullAmount;
  if (discount) {
    const reserved = await db.discountCode.updateMany({
      where: {
        id: discount.id,
        active: true,
        ...(discount.maxUses != null ? { usedCount: { lt: discount.maxUses } } : {}),
      },
      data: { usedCount: { increment: 1 } },
    });
    if (reserved.count === 0) return codeRefused("used_up");

    amount = quote.totalMinor;
  }

  const payLinkId = newPayLinkId();

  let codeId = null;
  let expiresAt;
  // Whatever this checkout holds (a product code, a place under the per-buyer limit, a use of a limited discount code)
  // comes back when Stripe closes it, so it closes after about 30 minutes instead of Stripe's default 24 hours.
  if (product.useCodes || product.perUserLimit != null || discount?.maxUses != null) {
    expiresAt = Math.floor(Date.now() / 1000) + CODE_CHECKOUT_TTL_S;
  }
  if (product.useCodes) {
    codeId = await reserveCode(product.id, payLinkId, new Date(expiresAt * 1000 + CODE_HOLD_GRACE_MS), db);
    if (!codeId) {
      if (discount) {
        await db.discountCode
          .update({ where: { id: discount.id }, data: { usedCount: { decrement: 1 } } })
          .catch(() => {});
      }
      return Response.json({ error: true, message: "This product is sold out." }, { status: 409 });
    }
  }

  const invoices = await buyerInvoicesFor(getStripe(), seller);

  try {
    const session = await getStripe().checkout.sessions.create(
      {
        mode: "payment",
        locale: stripeLocale(product.guild.locale),
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: product.currency.toLowerCase(),
              unit_amount: amount,
              product_data: { name: product.name },
            },
          },
        ],
        payment_intent_data: {
          application_fee_amount: applicationFee(amount, feePercentForUser(owner)),
        },
        ...buyerInvoiceParams(invoices, { guild_id: product.guild.id, product_id: product.id }),
        metadata: {
          guild_id: product.guild.id,
          product_id: product.id,
          product_name: product.name,
          discord_user_id: buyerId ?? "",
          seller_id: sellerId,
          pay_link_id: payLinkId,
          code_id: codeId ?? "",
          ...(supporter ? tipMetadata(supporter) : {}),
        },
        ...(expiresAt ? { expires_at: expiresAt } : {}),
        success_url: `${base}/paid?guild=${product.guild.id}${isLocale(product.guild.locale) && product.guild.locale !== "en" ? `&lang=${product.guild.locale}` : ""}`,
        cancel_url: `${base}/pay/${payLinkId}/canceled`,
      },
      { stripeAccount: seller, ...STRIPE_CALL }
    );

    notifyGuild(product.guild.id, "checkoutStarted", {
      title: "Checkout started",
      description:
        `${buyer || "Someone"} started checkout for **${product.name}**` +
        (discount ? ` with code **${codeInput}** (${discountLabel(discount)})` : "") +
        ".",
      color: "info",
    });

    const url = await createPayLink({
      id: payLinkId,
      url: session.url,
      sessionId: session.id,
      guildId: product.guild.id,
      discordUserId: buyerId,
      productName: product.name,
      codeId,
      productId: product.id,
      sellerId,
      discountCodeId: discount?.id ?? null,
      expiresAt: session.expires_at,
      db,
    });

    const stored = url === `${base}/pay/${payLinkId}`;
    const sellerKept = stored && sameSeller(await currentOwner(product.guild.id, db), owner);
    const productKept = sellerKept && (await productUnchanged(product, db));
    if (!productKept) {
      await expireCheckout({ id: payLinkId, sessionId: session.id, sellerId }, seller, db);
      if (stored) return sellerKept ? Response.json({ error: true, message: PRODUCT_CHANGED }, { status: 409 }) : ownerChanged();
      if (codeId) await releaseCode(payLinkId, db).catch(() => {});
      if (discount) {
        await db.discountCode
          .update({ where: { id: discount.id }, data: { usedCount: { decrement: 1 } } })
          .catch(() => {});
      }
      return Response.json({ error: true, message: "Could not start checkout" }, { status: 502 });
    }

    return Response.json({ error: false, url, pay_link_id: payLinkId, ...legalField(product.guild.locale) });
  } catch (error) {
    if (codeId) await releaseCode(payLinkId, db).catch(() => {});
    if (discount) {
      await db.discountCode
        .update({ where: { id: discount.id }, data: { usedCount: { decrement: 1 } } })
        .catch(() => {});
    }
    console.error("bot checkout failed:", error);
    return Response.json({ error: true, message: "Could not start checkout" }, { status: 502 });
  }
}

function legalField(locale = "en") {
  const legal = buyerLegalLinks(undefined, locale);
  return legal ? { legal } : {};
}

function limitReached(limit) {
  return Response.json(
    {
      error: true,
      message: limit === 1 ? "You already own this product." : `You can buy this product at most ${limit} times.`,
    },
    { status: 409 }
  );
}
