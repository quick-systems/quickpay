import { getStripe } from "@/lib/stripe";
import { stripeLocale } from "@/lib/locales";

// The customer portal buyers of website subscriptions use, one per seller account. Its login page lets a buyer sign in
// with the email they subscribed with (Stripe sends a one-time link), so the link can be shared with anyone: it shows
// nothing until the buyer proves the email is theirs. Buyers can update their card, see invoices and cancel at the end
// of the period. Found again by its metadata, so nothing is stored in the database.
export const PORTAL_VERSION = "website_subscriptions_v1";
const STRIPE_CALL = { timeout: 8_000, maxNetworkRetries: 1 };
const configurations = new Map();

export const PORTAL_FEATURES = Object.freeze({
  customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id"] },
  invoice_history: { enabled: true },
  payment_method_update: { enabled: true },
  subscription_cancel: {
    enabled: true,
    mode: "at_period_end",
    cancellation_reason: { enabled: true, options: ["too_expensive", "unused", "other"] },
  },
});

export async function websitePortalConfiguration(account, stripe = getStripe()) {
  if (!account) return null;
  const cached = configurations.get(account);
  if (cached) return cached;
  const options = { stripeAccount: account, ...STRIPE_CALL };
  const list = await stripe.billingPortal.configurations.list({ active: true, limit: 100 }, options);
  let configuration = (list?.data ?? []).find((item) => item?.metadata?.quickpay === PORTAL_VERSION);
  if (configuration && !configuration.login_page?.url) {
    configuration = await stripe.billingPortal.configurations.update(configuration.id, { login_page: { enabled: true } }, options);
  }
  if (!configuration) {
    configuration = await stripe.billingPortal.configurations.create(
      { features: PORTAL_FEATURES, login_page: { enabled: true }, metadata: { quickpay: PORTAL_VERSION } },
      { ...options, idempotencyKey: `website-portal-configuration:${account}:${PORTAL_VERSION}` }
    );
  }
  const found = { id: configuration.id, loginUrl: configuration.login_page?.url ?? null };
  configurations.set(account, found);
  return found;
}

// The shareable sign-in link of the seller's portal, sent as `manage_url`. A Stripe error never blocks what asked for
// it: the field is then null.
export async function manageUrlFor(account, stripe) {
  try {
    return (await websitePortalConfiguration(account, stripe))?.loginUrl ?? null;
  } catch (error) {
    console.error(`could not load the subscription portal of ${account}:`, error?.code ?? error?.message ?? error);
    return null;
  }
}

// A portal session for one subscriber, opened by the seller from the dashboard (for example to help a buyer by phone).
export async function portalSessionUrl(row, { returnUrl, locale = "en" } = {}) {
  if (!row?.stripeCustomerId || !row.stripeAccountId) return null;
  const stripe = getStripe();
  const configuration = await websitePortalConfiguration(row.stripeAccountId, stripe);
  const session = await stripe.billingPortal.sessions.create(
    { customer: row.stripeCustomerId, configuration: configuration.id, return_url: returnUrl, locale: stripeLocale(locale) },
    { stripeAccount: row.stripeAccountId, ...STRIPE_CALL }
  );
  return session.url;
}

export const forgetPortalConfigurations = () => configurations.clear();
