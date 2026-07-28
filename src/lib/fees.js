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
