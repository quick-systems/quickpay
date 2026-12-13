export { feePercentForUser } from "@/lib/plans";

/** Platform fee in minor units, matching Stripe's amount format. */
export function applicationFee(amountInMinorUnits, percent) {
  const amount = Number(amountInMinorUnits);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round((amount * percent) / 100);
}

export const LEGACY_CUTOFF = new Date(process.env.LEGACY_CUTOFF ?? "2026-07-21T00:00:00Z");

/** Whether this account predates the rewrite. */
export const isLegacyAccount = (user) =>
  Boolean(user?.createdAt) && new Date(user.createdAt) < LEGACY_CUTOFF;
