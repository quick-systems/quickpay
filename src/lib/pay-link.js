import { randomBytes } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { getBaseUrl, getStripe, isStripeConfigured } from "@/lib/stripe";
import { releaseCode } from "@/lib/product-codes";
import { SUBSCRIPTION_PRODUCT_PREFIX } from "@/lib/role-subscriptions";

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

export const PRUNE_GRACE_MS = 30 * 24 * 60 * 60 * 1000;

export const newPayLinkId = () => randomBytes(12).toString("base64url");

export async function createPayLink({
  id,
  url,
  sessionId,
  guildId,
  discordUserId,
  productName,
  codeId,
  productId,
  sellerId,
  discountCodeId,
  expiresAt,
  db = prisma,
}) {
  const expiry = expiresAt ? new Date(expiresAt * 1000) : new Date(Date.now() + DEFAULT_TTL_MS);

  try {
    await db.payLink.create({
      data: {
        id,
        url,
        sessionId,
        guildId: guildId || null,
        discordUserId: discordUserId || null,
        productName: productName || null,
        codeId: codeId || null,
        productId: productId || null,
        sellerId: sellerId || null,
        discountCodeId: discountCodeId || null,
        expiresAt: expiry,
      },
      select: { id: true },
    });

    prisma.payLink
      .deleteMany({
        where: {
          expiresAt: { lt: new Date(Date.now() - PRUNE_GRACE_MS) },
          // Same rules as the daily clean-up (housekeeping.js): a held discount is released first, and a role
          // subscription's link waits for its subscription to be recorded.
          OR: [{ discountCodeId: null }, { discountReleased: true }, { status: "EXPIRED" }],
          AND: [{ OR: [{ productId: null }, { NOT: { productId: { startsWith: SUBSCRIPTION_PRODUCT_PREFIX } } }, { status: "EXPIRED" }] }],
        },
      })
      .catch(() => {});

    return `${getBaseUrl()}/pay/${id}`;
  } catch (error) {
    console.error("could not store pay link:", error);
    return url;
  }
}

export async function markCheckout(where, status, db = prisma) {
  const from = status === "EXPIRED" ? ["PENDING", "CANCELED"] : ["PENDING"];
  try {
    const link = await db.payLink.findFirst({
      where: { ...where, status: { in: from } },
      select: { id: true, discountCodeId: true },
    });
    if (!link) return false;
    const moved = await db.payLink.updateMany({
      where: { id: link.id, status: { in: from } },
      data: { status },
    });
    if (moved.count !== 1 || status !== "EXPIRED") return moved.count === 1;
    await releaseCode(link.id, db);
    await releaseDiscount(link, db);
    return true;
  } catch (error) {
    console.error(`could not mark checkout ${status}:`, error);
    return false;
  }
}

export async function releaseCheckout(where) {
  try {
    const link = await prisma.payLink.findFirst({ where, select: { id: true, discountCodeId: true } });
    if (!link) return;
    await releaseCode(link.id);
    await releaseDiscount(link);
  } catch (error) {
    console.error("could not release checkout:", error);
  }
}

async function releaseDiscount(link, db = prisma) {
  if (!link.discountCodeId) return;
  const flipped = await db.payLink.updateMany({
    where: { id: link.id, discountReleased: false },
    data: { discountReleased: true },
  });
  if (flipped.count !== 1) return;
  await db.discountCode.updateMany({
    where: { id: link.discountCodeId, usedCount: { gt: 0 } },
    data: { usedCount: { decrement: 1 } },
  });
}

export async function expireSellerCheckouts({ guildId, sellerId }) {
  if (!guildId || !sellerId || !isStripeConfigured()) return 0;
  const [links, seller] = await Promise.all([
    prisma.payLink.findMany({
      where: { guildId, sellerId, status: { in: ["PENDING", "CANCELED"] }, expiresAt: { gt: new Date() } },
      select: { id: true, sessionId: true },
    }),
    prisma.user.findUnique({ where: { id: sellerId }, select: { stripeAccountId: true } }),
  ]);
  if (!links.length || !seller?.stripeAccountId) return 0;

  const paid = await prisma.sale.findMany({
    where: { payLinkId: { in: links.map((link) => link.id) } },
    select: { payLinkId: true },
  });
  const paidIds = new Set(paid.map((sale) => sale.payLinkId));

  const stripe = getStripe();
  const options = { stripeAccount: seller.stripeAccountId };
  let expired = 0;
  for (const link of links) {
    if (paidIds.has(link.id) || !link.sessionId) continue;
    let closed = false;
    try {
      const session = await stripe.checkout.sessions.expire(link.sessionId, {}, options);
      closed = session?.status === "expired";
    } catch (error) {
      const session = await stripe.checkout.sessions.retrieve(link.sessionId, {}, options).catch(() => null);
      closed = session?.status === "expired";
      if (!closed) console.error(`could not expire checkout ${link.id}:`, error?.message || error);
    }
    if (closed && (await markCheckout({ id: link.id }, "EXPIRED"))) expired += 1;
  }
  return expired;
}

export async function expireProductCheckouts(productId) {
  const result = { expired: 0, open: 0 };
  if (!productId) return result;
  const links = await prisma.payLink.findMany({
    where: { productId, status: { in: ["PENDING", "CANCELED"] }, expiresAt: { gt: new Date() } },
    select: { id: true, sessionId: true, sellerId: true },
  });
  if (!links.length) return result;

  const paid = await prisma.sale.findMany({
    where: { payLinkId: { in: links.map((link) => link.id) } },
    select: { payLinkId: true },
  });
  const paidIds = new Set(paid.map((sale) => sale.payLinkId));
  const unpaid = links.filter((link) => !paidIds.has(link.id) && link.sessionId);
  if (!unpaid.length) return result;
  if (!isStripeConfigured()) {
    result.open = unpaid.length;
    return result;
  }

  const sellerIds = [...new Set(unpaid.map((link) => link.sellerId).filter(Boolean))];
  const sellers = sellerIds.length
    ? await prisma.user.findMany({ where: { id: { in: sellerIds } }, select: { id: true, stripeAccountId: true } })
    : [];
  const accounts = new Map(sellers.map((seller) => [seller.id, seller.stripeAccountId]));

  const stripe = getStripe();
  for (const link of unpaid) {
    const account = accounts.get(link.sellerId);
    if (!account) {
      result.open += 1;
      continue;
    }
    const options = { stripeAccount: account };
    let closed = false;
    try {
      const session = await stripe.checkout.sessions.expire(link.sessionId, {}, options);
      closed = session?.status === "expired";
    } catch (error) {
      const session = await stripe.checkout.sessions.retrieve(link.sessionId, {}, options).catch(() => null);
      closed = session?.status === "expired";
      if (!closed) console.error(`could not expire checkout ${link.id}:`, error?.message || error);
    }
    if (closed) {
      await markCheckout({ id: link.id }, "EXPIRED");
      result.expired += 1;
    } else {
      result.open += 1;
    }
  }
  return result;
}
