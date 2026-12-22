import { HOLD_GRACE_MS, HOLD_SECONDS, applyCode, couponId } from "@/lib/discounts";
import { selfReferralReason } from "@/lib/affiliate-fraud";

const STRIPE_CALL = { timeout: 8_000, maxNetworkRetries: 1 };
const coupons = new Map();
const MAX_REMEMBERED = 5_000;

const lockCode = (tx, codeId) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`discount:${codeId}`}))`;

export async function liveHolds(db, codeId, now = new Date()) {
  return db.discountRedemption.count({ where: { discountCodeId: codeId, status: "held", expiresAt: { gt: now } } });
}

// Prices one product with a website code, counting the uses unpaid checkouts hold right now.
export async function quoteCode(db, code, { productId, amountMinor, currency, now = new Date() }) {
  const held = code.maxUses !== null && code.maxUses !== undefined ? await liveHolds(db, code.id, now) : 0;
  return applyCode(code, { productId, amountMinor, currency, held, now });
}

// Takes one use of a limited code for a checkout about to be created. Null when none is left.
export async function holdUse(db, code, { productId, amountMinor, currency, now = new Date() }) {
  return db.$transaction(async (tx) => {
    await lockCode(tx, code.id);
    const fresh = await tx.discountCode.findUnique({
      where: { id: code.id },
      select: { id: true, active: true, kind: true, percentOff: true, amountOff: true, currency: true, startsAt: true, expiresAt: true, productIds: true, maxUses: true, usedCount: true },
    });
    const held = await liveHolds(tx, code.id, now);
    const quote = applyCode(fresh, { productId, amountMinor, currency, held, now });
    if (!quote.ok) return { quote, hold: null };
    const hold = await tx.discountRedemption.create({
      data: {
        discountCodeId: code.id,
        sessionId: `pending_${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 12)}`,
        expiresAt: new Date(now.getTime() + HOLD_SECONDS * 1000 + HOLD_GRACE_MS),
      },
      select: { id: true },
    });
    return { quote, hold: hold.id };
  });
}

export const attachHold = (db, holdId, sessionId) =>
  db.discountRedemption.update({ where: { id: holdId }, data: { sessionId }, select: { id: true } });

export const dropHold = (db, holdId) => db.discountRedemption.deleteMany({ where: { id: holdId, status: "held" } });

export const releaseHold = (db, sessionId) =>
  db.discountRedemption.updateMany({ where: { sessionId, status: "held" }, data: { status: "released" } });

// A delayed payment method can take days; keep the use held until Stripe says how it ended.
export const extendHold = (db, sessionId, until) =>
  db.discountRedemption.updateMany({ where: { sessionId, status: "held" }, data: { expiresAt: until } });

export async function ensureCoupon(stripe, account, { codeId, code, currency, discountMinor }) {
  const id = couponId(codeId, currency, discountMinor);
  const key = `${account}:${id}`;
  if (coupons.has(key)) return id;
  try {
    await stripe.coupons.create(
      { id, amount_off: discountMinor, currency: String(currency).toLowerCase(), duration: "once", name: code.slice(0, 40), metadata: { quickpay_code: codeId } },
      { stripeAccount: account, ...STRIPE_CALL }
    );
  } catch (error) {
    if (error?.code !== "resource_already_exists") throw error;
  }
  if (coupons.size >= MAX_REMEMBERED) coupons.clear();
  coupons.set(key, true);
  return id;
}

export function commerceMetadata({ discount = null, attribution = null, page = null }) {
  const meta = {};
  if (discount) {
    meta.discount_code_id = discount.code.id;
    meta.discount_code = discount.code.code;
    meta.discount_minor = String(discount.discountMinor);
    meta.list_minor = String(discount.listMinor);
  }
  if (attribution) {
    meta.affiliate_id = attribution.affiliate.id;
    meta.affiliate_source = attribution.source;
    meta.affiliate_percent = String(Number(attribution.affiliate.commissionPercent));
  }
  if (page) meta.product_page = page;
  return meta;
}

const positiveInt = (value) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
};

// Who could be behind a referred sale on both sides: the affiliate (its email, its linked account's email and Discord)
// and the seller (email and Discord), for selfReferralReason.
async function referralParties(tx, affiliate, sellerId) {
  const userIds = [sellerId, affiliate.userId].filter(Boolean);
  const [users, accounts] = await Promise.all([
    tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true } }),
    tx.account.findMany({ where: { userId: { in: userIds }, provider: "discord" }, select: { userId: true, providerAccountId: true } }),
  ]);
  const emailOf = (id) => users.find((user) => user.id === id)?.email ?? null;
  const discordOf = (id) => accounts.filter((account) => account.userId === id).map((account) => account.providerAccountId);
  return {
    affiliate: { email: affiliate.email, userEmail: affiliate.userId ? emailOf(affiliate.userId) : null, discordIds: affiliate.userId ? discordOf(affiliate.userId) : [] },
    seller: { email: emailOf(sellerId), discordIds: discordOf(sellerId) },
  };
}

// Runs inside the transaction that records a website sale. Attribution never depends on the seller's plan: an
// affiliate a Free seller kept from Pro goes on earning, and refunds and disputes go on reversing its commission.
// A sale the buyer referred to themselves (or the seller bought) is recorded with a flag and no commission.
export async function recordCommerce(tx, { sale, meta, sessionId, sellerId, websiteId, currency, amountMinor, refundedMinor = 0, reversed = false, buyerEmail = null, buyerDiscordId = null }) {
  const result = { discount: null, referral: null };
  if (meta.discount_code_id) {
    const code = await tx.discountCode.findFirst({ where: { id: meta.discount_code_id, websiteId: websiteId ?? undefined }, select: { id: true } });
    if (code && websiteId) {
      await tx.discountCode.update({ where: { id: code.id }, data: { usedCount: { increment: 1 } } });
      await tx.discountRedemption.updateMany({ where: { sessionId, discountCodeId: code.id }, data: { status: "used", saleId: sale.id } });
      result.discount = code.id;
    }
  }
  if (meta.affiliate_id) {
    const affiliate = await tx.affiliate.findUnique({
      where: { id: meta.affiliate_id },
      select: { id: true, sellerId: true, commissionPercent: true, email: true, userId: true },
    });
    if (affiliate && affiliate.sellerId === sellerId) {
      const percent = Number(meta.affiliate_percent);
      const flag = buyerEmail || buyerDiscordId ? selfReferralReason({ buyerEmail, buyerDiscordId, ...(await referralParties(tx, affiliate, sellerId)) }) : null;
      const referral = await tx.affiliateReferral.create({
        data: {
          affiliateId: affiliate.id,
          sellerId,
          saleId: sale.id,
          source: meta.affiliate_source === "code" ? "code" : "link",
          commissionPercent: Number.isFinite(percent) && percent > 0 && percent <= 100 ? percent : affiliate.commissionPercent,
          currency,
          amountMinor,
          refundedMinor: Math.min(amountMinor, Math.max(0, refundedMinor)),
          reversed,
          flag,
        },
        select: { id: true },
      });
      result.referral = referral.id;
    }
  }
  return result;
}

export function saleDiscountFields(meta, fromMinor, currency) {
  const minor = positiveInt(meta.discount_minor);
  if (!meta.discount_code_id || !minor) return {};
  return {
    discountCodeId: String(meta.discount_code_id).slice(0, 64),
    discountCode: String(meta.discount_code ?? "").slice(0, 64) || null,
    discountAmount: fromMinor(minor, currency),
  };
}

// Sets the refunded total to what Stripe holds as refunded right now (succeeded and pending refunds), so a refund
// that later fails or is canceled gives the commission back. The caller reads that total from Stripe while holding
// the sale's lock, which is what keeps a late or out of order event from writing an older total.
export const syncReferralRefund = (db, saleId, refundedMinor) => {
  const minor = Math.max(0, Math.floor(Number(refundedMinor) || 0));
  return db.affiliateReferral.updateMany({ where: { saleId, NOT: { refundedMinor: minor } }, data: { refundedMinor: minor } });
};

export const syncReferralReversal = (db, saleId, reversed) =>
  db.affiliateReferral.updateMany({ where: { saleId }, data: { reversed: Boolean(reversed) } });
