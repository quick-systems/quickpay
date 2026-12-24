import { prisma } from "@/lib/prisma";
import { markCheckout } from "@/lib/pay-link";

// Stripe's answer when the platform can no longer reach a connected account: the account was deleted or it
// disconnected from the platform. A key, network, rate or server problem is never one of these.
const GONE_MESSAGE = /does not have access to account|no such account|application access may have been revoked|account (?:has been|was) (?:deleted|closed)/i;
const NOT_GONE_TYPES = new Set(["StripeAuthenticationError", "StripeConnectionError", "StripeAPIError", "StripeRateLimitError", "StripeIdempotencyError"]);

export function accountGoneError(error) {
  if (!error || typeof error !== "object" || NOT_GONE_TYPES.has(error.type)) return false;
  if (error.code === "account_invalid" || error.raw?.code === "account_invalid") return true;
  return GONE_MESSAGE.test(String(error.message ?? error.raw?.message ?? ""));
}

/** Throws when Stripe gives no clear answer, so the event is sent again later. */
async function accountGone(stripe, accountId) {
  try {
    return (await stripe.accounts.retrieve(accountId))?.deleted === true;
  } catch (error) {
    if (accountGoneError(error)) return true;
    throw error;
  }
}

/**
 * account.application.deauthorized: a seller's Stripe account left the platform. It is unlinked, so the dashboard asks
 * them to connect Stripe again and nothing is sold until they do, and the unpaid checkouts opened on it are closed,
 * which frees the codes and discount uses they held. An event that arrives late, after the seller connected the same
 * account again, changes nothing. Returns whether an account was unlinked.
 */
export async function forgetDeauthorizedAccount(stripe, accountId, now = new Date()) {
  if (typeof accountId !== "string" || !accountId || !(await accountGone(stripe, accountId))) return false;
  const seller = await prisma.user.findUnique({ where: { stripeAccountId: accountId }, select: { id: true } });
  if (!seller) return false;
  const { count } = await prisma.user.updateMany({ where: { id: seller.id, stripeAccountId: accountId }, data: { stripeAccountId: null } });
  if (count !== 1) return false;
  console.warn(`Stripe account ${accountId} left the platform; unlinked from user ${seller.id}`);

  const links = await prisma.payLink.findMany({
    where: { sellerId: seller.id, status: { in: ["PENDING", "CANCELED"] }, expiresAt: { gt: now } },
    select: { id: true },
  });
  const paid = links.length
    ? await prisma.sale.findMany({ where: { payLinkId: { in: links.map((link) => link.id) } }, select: { payLinkId: true } })
    : [];
  const paidIds = new Set(paid.map((sale) => sale.payLinkId));
  for (const link of links) if (!paidIds.has(link.id)) await markCheckout({ id: link.id }, "EXPIRED");
  return true;
}
