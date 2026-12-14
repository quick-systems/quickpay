import { PAID_PLANS, PLAN_CURRENCIES, planCurrency, planKey, planLookupKey, planOf, planPrice, subscriptionPlan } from "@/lib/plans";

// Stripe side of the shared seller plans. Keep this file identical in quickpay and quickshop.
export const LIVE_SUBSCRIPTION = new Set(["active", "trialing", "past_due"]);
export const ACTIVE_SUBSCRIPTION = new Set(["active", "trialing"]);

export const PLAN_PRODUCTS = {
  PRO: { id: "quicksystems_pro", name: "Pro plan, quickpay and quickshop" },
  NETWORK: { id: "quicksystems_network", name: "Network plan, quickpay and quickshop" },
};

export const BILLING_NOTE =
  "Company name and tax ID are optional. If you buy as a private person, leave them empty and your invoices show your name and address only.";

// Pro prices sold before Network existed: the lookup keys are recognised in pricePlan, the pinned id here.
export const legacyPriceIds = (env = globalThis.process?.env ?? {}) => [env.STRIPE_PRO_PRICE_ID].filter(Boolean);
export const planOfSubscription = (subscription, env = globalThis.process?.env ?? {}) => subscriptionPlan(subscription, legacyPriceIds(env));

// quickshop owns the subscriptions it sold; quickpay owns every other one, as with credit notes.
export const subscriptionApp = (subscription) =>
  subscription?.metadata?.app === "quickshop" ||
  (subscription?.items?.data ?? []).some((item) => item?.price?.lookup_key === "quickshop_pro_monthly")
    ? "quickshop"
    : "quickpay";

const knownProducts = new Set();
const knownPrices = new Map();

async function planProduct(stripe, plan) {
  const { id, name } = PLAN_PRODUCTS[plan];
  if (knownProducts.has(id)) return id;
  try {
    await stripe.products.retrieve(id);
  } catch (error) {
    if (error?.code !== "resource_missing") throw error;
    await stripe.products.create(
      { id, name, metadata: { quicksystems_plan: plan.toLowerCase() } },
      { idempotencyKey: `plan-product:${id}` }
    );
  }
  knownProducts.add(id);
  return id;
}

/** The monthly Stripe price of a paid plan in one currency, created on first use and replaced when its amount changes. */
export async function planPriceId(stripe, plan, currency, vars) {
  const id = planOf(plan);
  const code = planCurrency(currency);
  if (!PAID_PLANS.includes(id) || !code) throw new Error(`no price for ${plan} in ${currency}`);
  const unitAmount = Math.round(planPrice(id, code, vars) * 100);
  const lookupKey = planLookupKey(id, code);
  const cacheKey = `${lookupKey}:${unitAmount}`;
  if (knownPrices.has(cacheKey)) return knownPrices.get(cacheKey);

  const existing = (await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 }))?.data?.[0];
  let priceId = existing?.id;
  const matches =
    existing &&
    existing.unit_amount === unitAmount &&
    existing.currency === code.toLowerCase() &&
    existing.recurring?.interval === "month" &&
    (existing.recurring?.interval_count ?? 1) === 1;
  if (!matches) {
    const product = await planProduct(stripe, id);
    const created = await stripe.prices.create(
      {
        product,
        currency: code.toLowerCase(),
        unit_amount: unitAmount,
        recurring: { interval: "month" },
        lookup_key: lookupKey,
        transfer_lookup_key: true,
        metadata: { quicksystems_plan: id.toLowerCase() },
      },
      { idempotencyKey: `plan-price:${lookupKey}:${unitAmount}` }
    );
    priceId = created.id;
  }
  knownPrices.set(cacheKey, priceId);
  return priceId;
}

const portalConfigs = new Map();

function shortHash(text) {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let index = 0; index < text.length; index += 1) {
    a = Math.imul(a ^ text.charCodeAt(index), 0x01000193) >>> 0;
    b = Math.imul(b ^ text.charCodeAt(text.length - 1 - index), 0x811c9dc5) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

async function pinnedConfig(stripe, id) {
  try {
    const config = await stripe.billingPortal.configurations.retrieve(id);
    if (config?.active) return config.id;
    console.error(`STRIPE_PORTAL_CONFIG_ID ${id} is not active, using the managed portal setup`);
  } catch (error) {
    console.error(`STRIPE_PORTAL_CONFIG_ID ${id} could not be read, using the managed portal setup:`, error?.code ?? error?.message ?? error);
  }
  return null;
}

async function managedConfig(stripe, headline, vars) {
  const products = [];
  for (const plan of PAID_PLANS) {
    const prices = [];
    for (const currency of PLAN_CURRENCIES) prices.push(await planPriceId(stripe, plan, currency, vars));
    products.push({ product: PLAN_PRODUCTS[plan].id, prices });
  }
  const params = {
    business_profile: { headline },
    features: {
      customer_update: { enabled: true, allowed_updates: ["name", "email", "address", "tax_id"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ["price"],
        proration_behavior: "always_invoice",
        products,
      },
    },
  };
  const version = shortHash(JSON.stringify(params));

  const existing = await stripe.billingPortal.configurations.list({ active: true, is_default: false, limit: 100 });
  const found = (existing?.data ?? []).find((config) => config?.metadata?.quicksystems_portal === version);
  if (found) return found.id;

  const config = await stripe.billingPortal.configurations.create(
    { ...params, metadata: { quicksystems_portal: version } },
    { idempotencyKey: `plan-portal:${version}` }
  );
  return config.id;
}

/**
 * The billing portal setup: cancel at period end, billing details, invoices, and switching between Pro and
 * Network. STRIPE_PORTAL_CONFIG_ID pins one when it is active; otherwise the matching setup is reused or created.
 */
export async function portalConfigId(stripe, { headline = "quickpay and quickshop plans", env = globalThis.process?.env ?? {}, vars } = {}) {
  const pinned = String(env.STRIPE_PORTAL_CONFIG_ID ?? "").trim();
  const key = JSON.stringify([pinned, headline, vars ?? null]);
  if (!portalConfigs.has(key)) {
    const pending = (async () => (pinned && (await pinnedConfig(stripe, pinned))) || managedConfig(stripe, headline, vars))();
    portalConfigs.set(key, pending);
    pending.catch(() => portalConfigs.delete(key));
  }
  return portalConfigs.get(key);
}

export async function liveSubscriptions(stripe, customer) {
  if (!customer) return [];
  const list = await stripe.subscriptions.list({ customer, status: "all", limit: 100 });
  return (list?.data ?? []).filter((subscription) => LIVE_SUBSCRIPTION.has(subscription?.status));
}

export function planCheckoutParams({ plan, price, customer, userId, app, successUrl, cancelUrl }) {
  const key = planKey(plan);
  return {
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    customer,
    client_reference_id: userId,
    metadata: { userId, plan: key, app },
    subscription_data: { metadata: { userId, plan: key, app } },
    allow_promotion_codes: true,
    billing_address_collection: "required",
    tax_id_collection: { enabled: true, required: "never" },
    customer_update: { name: "auto", address: "auto" },
    custom_text: { submit: { message: BILLING_NOTE } },
    success_url: successUrl,
    cancel_url: cancelUrl,
  };
}

/** A Stripe page that shows the prorated amount and switches the single plan item to the new plan's price. */
export async function planChangeUrl(stripe, { customer, subscription, plan, returnUrl, doneUrl, configuration, vars }) {
  const items = subscription?.items?.data ?? [];
  if (items.length !== 1) throw new Error(`subscription ${subscription?.id} does not have exactly one item`);
  const currency = planCurrency(subscription.currency);
  if (!currency) throw new Error(`subscription ${subscription.id} is billed in ${subscription.currency}`);
  const price = await planPriceId(stripe, plan, currency, vars);
  const session = await stripe.billingPortal.sessions.create({
    customer,
    configuration,
    return_url: returnUrl,
    flow_data: {
      type: "subscription_update_confirm",
      subscription_update_confirm: { subscription: subscription.id, items: [{ id: items[0].id, price, quantity: 1 }] },
      after_completion: { type: "redirect", redirect: { return_url: doneUrl } },
    },
  });
  return session.url;
}

/** A Stripe page that asks the seller to confirm ending the subscription at the end of the paid period. */
export async function cancelPlanUrl(stripe, { customer, subscription, returnUrl, doneUrl, configuration }) {
  const session = await stripe.billingPortal.sessions.create({
    customer,
    configuration,
    return_url: returnUrl,
    flow_data: {
      type: "subscription_cancel",
      subscription_cancel: { subscription: subscription.id },
      after_completion: { type: "redirect", redirect: { return_url: doneUrl } },
    },
  });
  return session.url;
}

/** What the seller's stored subscription says now: its plan, currency and any scheduled end. */
export async function subscriptionSummary(stripe, user, env = globalThis.process?.env ?? {}) {
  if (!user?.stripeSubscriptionId) return null;
  const subscription = await stripe.subscriptions.retrieve(user.stripeSubscriptionId);
  const end = subscription.cancel_at || subscription.items?.data?.[0]?.current_period_end || subscription.current_period_end;
  const scheduled = subscription.cancel_at_period_end || (subscription.cancel_at != null && subscription.status !== "canceled");
  return {
    id: subscription.id,
    status: subscription.status,
    plan: planOfSubscription(subscription, env),
    currency: planCurrency(subscription.currency),
    cancelAt: scheduled && end && end * 1000 > Date.now() ? end * 1000 : null,
    subscription,
  };
}
