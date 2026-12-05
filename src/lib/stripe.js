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

export const platformApplicationId = () => process.env.STRIPE_CONNECT_APPLICATION_ID || null;

export const isWebhookConfigured = () =>
  Boolean(process.env.STRIPE_WEBHOOK_SECRET || process.env.STRIPE_WEBHOOK_SECRET_CONNECT);

export function constructWebhookEvent(payload, signature) {
  const secrets = [
    process.env.STRIPE_WEBHOOK_SECRET,
    process.env.STRIPE_WEBHOOK_SECRET_CONNECT,
  ].filter(Boolean);
  if (!secrets.length) throw new Error("No Stripe webhook signing secret is set");

  let lastError;
  for (const secret of secrets) {
    try {
      return getStripe().webhooks.constructEvent(payload, signature, secret);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

export const PLATFORM_FEE_PERCENT = Number(process.env.PLATFORM_FEE_PERCENT ?? 5);

export function calculateApplicationFee(amountInMinorUnits, percent = PLATFORM_FEE_PERCENT) {
  const amount = Number(amountInMinorUnits);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round((amount * percent) / 100);
}

export const getBaseUrl = () =>
  (process.env.NEXTAUTH_URL || "http://localhost:3000").replace(/\/$/, "");
