import { feePercentForUser } from "@/lib/fees";
import { toMinorUnits } from "@/lib/currencies";
import { stripeLocale } from "@/lib/locales";
import { manageUrlFor } from "@/lib/website-subscription-portal";
import { WEBSITE_SUBSCRIPTION, isWebsiteSubscriptionMeta, recurringOf } from "@/lib/website-subscriptions";

const idOf = (value) => (typeof value === "string" ? value : value?.id ?? null);

// The Stripe product of a website product, on the seller's own account, and its id there.
export const stripeProductId = (button) => `quickpay_${button.id}`;

// The Stripe price for one product, interval, currency and amount. A new amount (or interval or currency) gets a new
// price, so existing subscribers keep what they signed up for.
export function priceLookupKey(button, interval) {
  const currency = String(button.currency).toLowerCase();
  return `quickpay_${button.id}_${interval}_${currency}_${toMinorUnits(button.price, button.currency)}`;
}

async function stripeProduct(stripe, button, websiteId, options) {
  const id = stripeProductId(button);
  const fields = { name: button.name, metadata: { quickpay: WEBSITE_SUBSCRIPTION, button_id: button.id, website_id: websiteId } };
  let current = null;
  try {
    current = await stripe.products.retrieve(id, {}, options);
  } catch (error) {
    if (error?.code !== "resource_missing" && error?.statusCode !== 404) throw error;
  }
  if (!current) {
    return stripe.products.create({ id, ...fields }, { ...options, idempotencyKey: `website-subscription-product:${id}` });
  }
  if (current.name !== button.name || current.active === false) {
    return stripe.products.update(id, { ...fields, active: true }, options);
  }
  return current;
}

// Creates the price on the seller's account the first time, and finds it by its lookup key after that.
export async function websiteSubscriptionPrice(stripe, button, websiteId, options) {
  const { interval } = recurringOf(button);
  const lookupKey = priceLookupKey(button, interval);
  const product = await stripeProduct(stripe, button, websiteId, options);
  const found = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 }, options);
  const existing = found?.data?.[0];
  if (existing?.id && idOf(existing.product) === product.id) return existing.id;
  const price = await stripe.prices.create(
    {
      product: product.id,
      currency: button.currency.toLowerCase(),
      unit_amount: toMinorUnits(button.price, button.currency),
      recurring: { interval },
      lookup_key: lookupKey,
      transfer_lookup_key: true,
      metadata: { quickpay: WEBSITE_SUBSCRIPTION, button_id: button.id },
    },
    options
  );
  return price.id;
}

// The metadata of the checkout and of the subscription it creates. Webhooks route on `kind` (and `quickpay`), and the
// website, product and seller in it are checked against the database before anything is recorded.
export function subscriptionMetadata({ websiteId, button, sellerId, page = null }) {
  return {
    quickpay: WEBSITE_SUBSCRIPTION,
    kind: WEBSITE_SUBSCRIPTION,
    website_id: websiteId,
    button_id: button.id,
    button_name: String(button.name).slice(0, 80),
    seller_id: sellerId,
    interval: recurringOf(button).interval,
    ...(page ? { page } : {}),
  };
}

// The Checkout Session for a recurring website product: subscription mode on the seller's account, the platform fee as
// a percent of every invoice (the seller's plan decides it, and invoice.created keeps it current on renewals), the
// product's free trial, and buyer invoices with billing details when the seller has them on. Codes never apply.
export async function websiteSubscriptionCheckoutParams({ stripe, button, websiteId, owner, account, invoices = false, page = null, returnUrl, locale }) {
  const recurring = recurringOf(button);
  if (!recurring) throw new Error(`button ${button.id} is not recurring`);
  const options = { stripeAccount: account };
  const price = await websiteSubscriptionPrice(stripe, button, websiteId, options);
  const fee = Math.round(feePercentForUser(owner) * 100) / 100;
  const metadata = subscriptionMetadata({ websiteId, button, sellerId: owner.id, page });
  return {
    ui_mode: "embedded_page",
    mode: "subscription",
    locale: stripeLocale(locale),
    line_items: [{ price, quantity: 1 }],
    subscription_data: {
      ...(fee > 0 ? { application_fee_percent: fee } : {}),
      ...(recurring.trialDays > 0 ? { trial_period_days: recurring.trialDays } : {}),
      metadata,
    },
    ...(invoices ? { tax_id_collection: { enabled: true }, billing_address_collection: "required" } : {}),
    metadata,
    return_url: returnUrl,
  };
}

// What the paid return check adds for a subscription checkout: where the buyer manages it. Nothing for other checkouts.
export async function subscriptionReturnInfo(session, account) {
  if (session?.mode !== "subscription" || !isWebsiteSubscriptionMeta(session.metadata)) return {};
  return { mode: "subscription", manage_url: await manageUrlFor(account) };
}
