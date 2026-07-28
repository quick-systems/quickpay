import Stripe from "stripe";

let client = null;

export function getStripe() {
  if (client) return client;

  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");

  client = new Stripe(key);
  return client;
}

export const isStripeConfigured = () => Boolean(process.env.STRIPE_SECRET_KEY);

/** quickpay's cut of every sale, in percent. Stripe's own fee is separate. */
export const PLATFORM_FEE_PERCENT = Number(process.env.PLATFORM_FEE_PERCENT ?? 5);

/** Platform fee in minor units (grosz/cents), matching Stripe's amount format. */
export function calculateApplicationFee(amountInMinorUnits, percent = PLATFORM_FEE_PERCENT) {
  const amount = Number(amountInMinorUnits);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round((amount * percent) / 100);
}

export const getBaseUrl = () =>
  (process.env.NEXTAUTH_URL || "http://localhost:3000").replace(/\/$/, "");
