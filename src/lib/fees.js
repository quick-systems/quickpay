/**
 * Everyone can sell for free with a per-sale cut. Pro is a flat monthly
 * subscription that removes the per-sale fee entirely, so heavy sellers pay a
 * predictable amount instead of a growing percentage.
 */
export const FREE_FEE_PERCENT = Number(process.env.FREE_FEE_PERCENT ?? 5);
export const PRO_FEE_PERCENT = Number(process.env.PRO_FEE_PERCENT ?? 0);
export const PRO_PRICE_MONTHLY = Number(process.env.PRO_PRICE_MONTHLY ?? 4.99);

/** Monthly sales at which Pro pays for itself. */
export const PRO_BREAK_EVEN = PRO_PRICE_MONTHLY / ((FREE_FEE_PERCENT - PRO_FEE_PERCENT) / 100);

/** The cut that applies to a given seller. */
export function feePercentForUser(user) {
  if (user?.feePercentOverride != null) return Number(user.feePercentOverride);
  return user?.accountType === "PRO" ? PRO_FEE_PERCENT : FREE_FEE_PERCENT;
}

/** Platform fee in minor units, matching Stripe's amount format. */
export function applicationFee(amountInMinorUnits, percent) {
  const amount = Number(amountInMinorUnits);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round((amount * percent) / 100);
}

/**
 * Accounts created before this were carried over from the PHP quickpay.
 *
 * The whole legacy set was written in one import batch on 2026-07-20, so any
 * account older than the day after is a returning seller. They get the notice
 * explaining why their products need adding again; anyone who signs up from
 * here on never sees it.
 */
export const LEGACY_CUTOFF = new Date(process.env.LEGACY_CUTOFF ?? "2026-07-21T00:00:00Z");

/** Whether this account predates the rewrite. */
export const isLegacyAccount = (user) =>
  Boolean(user?.createdAt) && new Date(user.createdAt) < LEGACY_CUTOFF;
