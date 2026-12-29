import assert from "node:assert/strict";
import { test } from "node:test";

import { checkoutThemeModule, loadModule } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const DAY = 24 * 60 * 60;
const DAY_MS = DAY * 1000;
const process = { env: {} };
const unix = (date = new Date()) => Math.floor(date.getTime() / 1000);
const plain = (value) => JSON.parse(JSON.stringify(value));

const lib = await loadModule("src/lib/website-subscriptions.js", {}, { Math, JSON, Number, Object, Date });

const META = {
  quickpay: "website_subscription",
  kind: "website_subscription",
  website_id: "web_1",
  button_id: "btn_1",
  button_name: "Pro",
  seller_id: "seller_1",
  interval: "month",
};

const ROLE_META = { quickpay: "role_subscription", guild_id: "guild_1", seller_id: "seller_1" };

const SALE_DEFAULTS = { refundedAt: null, disputeOutcome: null, paymentIntentId: null };

function subscription(id, { start = unix() - 60, days = 30, ...overrides } = {}) {
  return {
    id,
    object: "subscription",
    status: "active",
    application: "ca_platform",
    application_fee_percent: 4.5,
    metadata: { ...META },
    customer: { id: "cus_1", email: "buyer@example.test" },
    cancel_at_period_end: false,
    cancel_at: null,
    canceled_at: null,
    ended_at: null,
    trial_end: null,
    items: { data: [{ current_period_start: start, current_period_end: start + days * DAY, price: { unit_amount: 999, currency: "eur", recurring: { interval: "month" } } }] },
    ...overrides,
  };
}

// The database lock every write of a subscription takes (pg_advisory_xact_lock) makes its transactions run one at a
// time; the in-memory database does the same by running transactions one after another.
function serialised(prisma) {
  let chain = Promise.resolve();
  const run = prisma.$transaction;
  prisma.$transaction = (operations) => {
    if (typeof operations !== "function") return run(operations);
    const next = chain.then(() => run(operations));
    chain = next.catch(() => {});
    return next;
  };
  return prisma;
}

async function world({ deliverFails = () => false, graceDays = 3, trialDays = null, webhookUrl = "https://shop.example/hook", seller = {} } = {}) {
  const db = memoryPrisma(
    {
      user: [{ id: "seller_1", stripeAccountId: "acct_1", accountType: "BASIC", feePercentOverride: 4.5, deletedAt: null, ...seller }],
      website: [{ id: "web_1", ownerId: "seller_1", webhookUrl, webhookSecret: "whsec_test" }],
      checkoutButton: [{ id: "btn_1", websiteId: "web_1", name: "Pro", price: 9.99, currency: "EUR", interval: "month", trialDays, graceDays }],
      websiteSubscription: [],
      roleSubscription: [],
      sale: [],
    },
    { sale: { websiteSubscription: ["websiteSubscription", "websiteSubscriptionId"] }, checkoutButton: { website: ["website", "websiteId"] } },
    { sale: SALE_DEFAULTS, websiteSubscription: { accessEndedAt: null, accessUntil: null, updatedAt: new Date(0) } }
  );
  const prisma = serialised(db.prisma);
  // updatedAt follows every write, as Prisma's @updatedAt does.
  const update = prisma.websiteSubscription.update;
  prisma.websiteSubscription.update = (args) => update({ ...args, data: { ...args.data, updatedAt: new Date() } });

  const sent = [];
  const seen = new Set();
  const deliverWebhook = async (url, secret, event, data, delivery) => {
    if (deliverFails(event)) throw new Error("database is away");
    if (delivery?.dedupeKey && seen.has(`${delivery.websiteId}:${delivery.dedupeKey}`)) return { ok: true, duplicate: true };
    if (delivery?.dedupeKey) seen.add(`${delivery.websiteId}:${delivery.dedupeKey}`);
    sent.push({ url, secret, event, data: plain(data), delivery });
    return { ok: true };
  };

  const calls = [];
  const state = { subs: new Map(), invoices: new Map(), refunded: new Set(), sessions: [], prices: [], portal: [] };
  const stripe = {
    subscriptions: {
      retrieve: async (id, params, options) => {
        calls.push(["subscriptions.retrieve", id, options?.stripeAccount]);
        assert.equal(options?.stripeAccount, "acct_1");
        const sub = state.subs.get(id);
        if (!sub) throw Object.assign(new Error("No such subscription"), { code: "resource_missing" });
        return structuredClone(sub);
      },
      update: async (id, params, options) => {
        calls.push(["subscriptions.update", id, params, options.stripeAccount]);
        const sub = state.subs.get(id);
        if (params.cancel_at === "") sub.cancel_at = null;
        else Object.assign(sub, params);
        return structuredClone(sub);
      },
      cancel: async (id, params, options) => {
        calls.push(["subscriptions.cancel", id, options.stripeAccount, options.idempotencyKey]);
        Object.assign(state.subs.get(id), { status: "canceled", canceled_at: unix(), ended_at: unix() });
        return structuredClone(state.subs.get(id));
      },
    },
    invoices: {
      retrieve: async (id) => structuredClone(state.invoices.get(id)),
      update: async (id, params, options) => {
        calls.push(["invoices.update", id, params, options.stripeAccount]);
        return { id, ...params };
      },
      list: async (params) => ({
        data: structuredClone(
          [...state.invoices.values()].filter((invoice) => invoice.parent?.subscription_details?.subscription === params.subscription && invoice.status === params.status)
        ),
      }),
    },
    invoicePayments: {
      list: async (params) => {
        if (params.invoice) {
          const invoice = state.invoices.get(params.invoice);
          return { data: invoice?.pi ? [{ payment: { type: "payment_intent", payment_intent: invoice.pi } }] : [] };
        }
        const invoice = [...state.invoices.values()].find((candidate) => candidate.pi === params.payment.payment_intent);
        return { data: invoice ? [{ invoice: structuredClone(invoice) }] : [] };
      },
    },
    paymentIntents: {
      retrieve: async (id) => ({
        id,
        application: "ca_platform",
        application_fee_amount: 45,
        latest_charge: { id: `ch_${id}`, refunded: state.refunded.has(id), disputed: false, application_fee: "fee_1", application_fee_amount: 45 },
      }),
    },
    refunds: {
      create: async (params, options) => {
        calls.push(["refunds.create", params.payment_intent, options.stripeAccount, options.idempotencyKey]);
        state.refunded.add(params.payment_intent);
        return { id: "re_1" };
      },
      list: async () => ({ data: [] }),
    },
    creditNotes: { list: async () => ({ data: [] }) },
    checkout: {
      sessions: {
        list: async (params, options) => {
          calls.push(["checkout.sessions.list", options.stripeAccount, params.status]);
          return { data: structuredClone(state.sessions), has_more: false };
        },
        create: async (params, options) => {
          calls.push(["checkout.sessions.create", params, options.stripeAccount]);
          return { id: "cs_new", client_secret: "cs_secret" };
        },
      },
    },
    products: {
      retrieve: async (id) => {
        const product = state.product?.id === id ? state.product : null;
        if (!product) throw Object.assign(new Error("No such product"), { code: "resource_missing" });
        return structuredClone(product);
      },
      create: async (params) => (state.product = { ...params, active: true }),
      update: async (id, params) => Object.assign(state.product, params),
    },
    prices: {
      list: async (params) => ({ data: state.prices.filter((price) => params.lookup_keys.includes(price.lookup_key)) }),
      create: async (params, options) => {
        calls.push(["prices.create", params, options.stripeAccount]);
        const price = { id: `price_${state.prices.length + 1}`, ...params };
        state.prices.push(price);
        return price;
      },
    },
    billingPortal: {
      configurations: {
        list: async () => ({ data: structuredClone(state.portal) }),
        create: async (params, options) => {
          calls.push(["billingPortal.configurations.create", params, options.stripeAccount]);
          const configuration = { id: "bpc_1", ...params, login_page: { enabled: true, url: "https://billing.stripe.com/p/login/test_1" } };
          state.portal.push(configuration);
          return configuration;
        },
        update: async (id, params) => Object.assign(state.portal.find((item) => item.id === id), params),
      },
      sessions: {
        create: async (params, options) => {
          calls.push(["billingPortal.sessions.create", params, options.stripeAccount]);
          return { url: "https://billing.stripe.com/p/session/test_1" };
        },
      },
    },
    disputes: { list: async () => ({ data: [] }) },
  };

  const stripeModule = {
    getStripe: () => stripe,
    isStripeConfigured: () => true,
    isWebhookConfigured: () => true,
    platformApplicationId: () => "ca_platform",
    constructWebhookEvent: (payload) => JSON.parse(payload),
    getBaseUrl: () => "https://quickpay.example",
  };
  const fees = await loadModule("src/lib/fees.js", {}, { process });
  const portal = await loadModule("src/lib/website-subscription-portal.js", { "@/lib/stripe": stripeModule });
  const sync = await loadModule(
    "src/lib/website-subscription-sync.js",
    {
      "@/lib/prisma": { prisma },
      "@/lib/stripe": stripeModule,
      "@/lib/fees": fees,
      "@/lib/deliver-webhook": { deliverWebhook },
      "@/lib/stored-secret": { websiteWebhookSecret: (website) => website?.webhookSecret ?? null },
      "@/lib/website-subscription-portal": portal,
    },
    { process }
  );
  const manage = await loadModule("src/lib/website-subscription-manage.js", {
    "@/lib/prisma": { prisma },
    "@/lib/stripe": stripeModule,
    "@/lib/refunds": await loadModule("src/lib/refunds.js", {}),
    "@/lib/website-subscription-sync": sync,
  });
  const roleEvents = [];
  const webhook = await loadModule("src/app/api/webhooks/stripe/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/stripe": stripeModule,
    "@/lib/notify": { notifyGuild: async () => {} },
    "@/lib/deliver-webhook": { deliverWebhook },
    "@/lib/pay-link": { markCheckout: async () => {}, releaseCheckout: async () => {} },
    "@/lib/product-codes": { claimCodeForSale: async () => null, CODE_PENDING: "", LIMIT_EXCEEDED: "", OUT_OF_CODES: "" },
    "@/lib/deliveries": { DISPUTE_RELEASED: "", lockRoleStack: async () => {} },
    "@/lib/role-subscription-sync": {
      handleRoleSubscriptionEvent: async (event) => (roleEvents.push(event.type), true),
      awaitedRoleSubscriptionPayment: async () => false,
    },
    "@/lib/website-subscription-sync": sync,
  }, { process });

  const send = (type, object, extra = {}) =>
    webhook.POST(new Request("https://quickpay.example/api/webhooks/stripe", {
      method: "POST",
      body: JSON.stringify({ id: `evt_${Math.random()}`, type, created: unix(), account: "acct_1", data: { object }, ...extra }),
    }));
  const invoice = (n, overrides = {}) => {
    const value = {
      id: `in_${n}`,
      object: "invoice",
      status: "paid",
      amount_paid: 999,
      amount_due: 999,
      total: 999,
      currency: "eur",
      customer_email: "buyer@example.test",
      application_fee_amount: 45,
      billing_reason: n === 1 ? "subscription_create" : "subscription_cycle",
      parent: { subscription_details: { subscription: "sub_1", metadata: { ...META } } },
      pi: `pi_${n}`,
      created: unix() + n,
      ...overrides,
    };
    state.invoices.set(value.id, value);
    return value;
  };
  const checkoutCompleted = (overrides = {}) =>
    send("checkout.session.completed", {
      id: "cs_1",
      object: "checkout.session",
      mode: "subscription",
      payment_status: "paid",
      subscription: "sub_1",
      invoice: "in_1",
      metadata: { ...META },
      ...overrides,
    });
  const subscribe = async (overrides = {}) => {
    state.subs.set("sub_1", subscription("sub_1", overrides));
    invoice(1);
    return checkoutCompleted();
  };
  const updated = (patch) => {
    Object.assign(state.subs.get("sub_1"), patch);
    return send("customer.subscription.updated", { id: "sub_1", object: "subscription", metadata: { ...META } });
  };
  const row = () => db.tables.websiteSubscription[0];
  const events = (name) => sent.filter((item) => item.event === name);

  return { db, prisma, sync, manage, portal, stripe, state, calls, sent, events, send, invoice, subscribe, checkoutCompleted, updated, row, roleEvents, fees };
}

test("a recurring button opens Checkout in subscription mode on the seller's account, with the plan fee as a percent, the trial and the metadata on both", async () => {
  const w = await world({ trialDays: 7 });
  const checkout = await loadModule("src/lib/website-subscription-checkout.js", {
    "@/lib/fees": w.fees,
    "@/lib/website-subscription-portal": w.portal,
  });
  const button = { id: "btn_1", name: "Pro", price: 9.99, currency: "EUR", interval: "month", trialDays: 7 };
  const owner = { id: "seller_1", accountType: "BASIC", feePercentOverride: 4.5 };
  const params = await checkout.websiteSubscriptionCheckoutParams({
    stripe: w.stripe,
    button,
    websiteId: "web_1",
    owner,
    account: "acct_1",
    invoices: true,
    returnUrl: "https://shop.example/?quickpay=paid&quickpay_session={CHECKOUT_SESSION_ID}",
    locale: "pl",
  });
  assert.equal(params.mode, "subscription");
  assert.equal(params.ui_mode, "embedded_page");
  assert.equal(params.subscription_data.application_fee_percent, 4.5);
  assert.equal(params.subscription_data.trial_period_days, 7);
  assert.equal(params.metadata.kind, "website_subscription");
  assert.deepEqual(params.subscription_data.metadata, params.metadata, "the subscription carries the same metadata as the checkout");
  assert.deepEqual(
    { website_id: params.metadata.website_id, button_id: params.metadata.button_id, seller_id: params.metadata.seller_id },
    { website_id: "web_1", button_id: "btn_1", seller_id: "seller_1" }
  );
  assert.equal("payment_method_types" in params, false, "dynamic payment methods");
  assert.equal("discounts" in params, false, "no codes on subscriptions");
  assert.equal(params.billing_address_collection, "required", "buyer invoices collect billing details");
  assert.equal("invoice_creation" in params, false, "subscriptions invoice on their own; invoice_creation is for payment mode");
  assert.equal(params.line_items[0].price, "price_1");
  const created = w.calls.find(([name]) => name === "prices.create");
  assert.equal(created[2], "acct_1", "the price lives on the seller's account");
  assert.deepEqual(plain(created[1].recurring), { interval: "month" });
  assert.equal(created[1].unit_amount, 999);

  const again = await checkout.websiteSubscriptionCheckoutParams({ stripe: w.stripe, button, websiteId: "web_1", owner, account: "acct_1", returnUrl: "x", locale: "en" });
  assert.equal(again.line_items[0].price, "price_1", "the same price is reused");
  const changed = await checkout.websiteSubscriptionCheckoutParams({ stripe: w.stripe, button: { ...button, price: 12 }, websiteId: "web_1", owner, account: "acct_1", returnUrl: "x", locale: "en" });
  assert.equal(changed.line_items[0].price, "price_2", "a new price gets a new Stripe price, existing subscribers keep theirs");

  const network = await checkout.websiteSubscriptionCheckoutParams({ stripe: w.stripe, button: { ...button, trialDays: null }, websiteId: "web_1", owner: { ...owner, feePercentOverride: 0 }, account: "acct_1", returnUrl: "x", locale: "en" });
  assert.equal("application_fee_percent" in network.subscription_data, false, "no fee, no fee parameter");
  assert.equal("trial_period_days" in network.subscription_data, false);
});

async function checkoutRoute(button) {
  const created = [];
  const limiter = {
    rateLimit: async () => ({ ok: true, count: 1 }),
    clientIp: () => "203.0.113.9",
    currentCount: async () => 0,
    networkKey: (value) => value,
    statusClientAllowed: async () => ({ ok: true }),
    statusSiteAllowed: async () => ({ ok: true }),
    tooManyRequests: () => new Response("slow down", { status: 429 }),
  };
  const stripe = {
    checkout: {
      sessions: {
        create: async (params, options) => {
          created.push({ params, account: options.stripeAccount });
          return { id: "cs_new", client_secret: "cs_secret" };
        },
        retrieve: async () => ({ status: "complete", payment_status: "paid", mode: "subscription", metadata: { ...META } }),
      },
    },
  };
  const route = await loadModule("src/app/api/checkout-session/route.js", {
    "@/lib/guilds": { chargesEnabled: async () => true },
    "@/lib/prisma": {
      prisma: {
        checkoutButton: { findFirst: async () => button },
        website: { findUnique: async () => ({ owner: { stripeAccountId: "acct_1" } }) },
        discountCode: { findFirst: async () => null },
        affiliate: { findFirst: async () => { throw new Error("affiliate codes are never looked up for a subscription"); } },
      },
    },
    "@/lib/stripe": { getStripe: () => stripe, isStripeConfigured: () => true, platformApplicationId: () => "ca_platform" },
    "@/lib/fees": { feePercentForUser: () => 4.5, applicationFee: () => 45 },
    "@/lib/rate-limit": limiter,
    "@/lib/origin": { normaliseOrigin: (value) => value },
    "@/lib/buyer-legal": { buyerLegalLinks: () => null },
    "@/lib/checkout-theme": await checkoutThemeModule(),
    "@/lib/billing-documents": { buyerInvoicesFor: async () => false, buyerInvoiceParams: () => ({}) },
    "@/lib/payment-methods": { ensurePaymentMethodDomain: async () => {} },
    "@/lib/website-subscription-checkout": {
      websiteSubscriptionCheckoutParams: async (args) => ({ mode: "subscription", ui_mode: "embedded_page", metadata: { kind: "website_subscription", button_id: args.button.id }, return_url: args.returnUrl }),
      subscriptionReturnInfo: async (session) => (session.mode === "subscription" ? { mode: "subscription", manage_url: "https://billing.stripe.com/p/login/test_1" } : {}),
    },
  }, { process: { env: {} }, URL, Math });
  const post = (extra = {}) => route.POST(new Request("https://quickpay.example/api/checkout-session", {
    method: "POST",
    body: JSON.stringify({ website_id: "web_1", button_id: "btn_1", return_url: "https://shop.example/pricing", ...extra }),
  }));
  return { route, post, created };
}

const ROUTE_BUTTON = {
  id: "btn_1",
  name: "Pro",
  price: 9.99,
  currency: "EUR",
  tipSettings: null,
  interval: "month",
  trialDays: 7,
  redirectUrl: null,
  pageEnabled: false,
  pageSlug: null,
  website: {
    domain: "https://shop.example",
    redirectUrl: null,
    locale: "en",
    linkOnly: false,
    domainVerifiedAt: new Date(0),
    owner: { id: "seller_1", stripeAccountId: "acct_1", accountType: "BASIC", feePercentOverride: 4.5, deletedAt: null, affiliateCookieDays: 30 },
  },
};

test("a subscription checkout refuses discount and referral codes with a clear message, ignores referral links, and keeps every one-time check", async () => {
  const { post, created, route } = await checkoutRoute(ROUTE_BUTTON);
  const coded = await post({ code: "SAVE10" });
  assert.equal(coded.status, 422);
  const body = await coded.json();
  assert.equal(body.code_error, "subscription");
  assert.match(body.message, /do not apply to subscriptions/);
  assert.equal(created.length, 0);

  const ok = await post({ ref: "FRIEND", ref_at: Date.now() });
  assert.equal(ok.status, 200);
  assert.equal(created[0].account, "acct_1", "on the seller's connected account");
  assert.equal(created[0].params.mode, "subscription");
  assert.match(created[0].params.return_url, /quickpay=paid&quickpay_session=\{CHECKOUT_SESSION_ID\}/);
  assert.equal((await ok.json()).pricing, undefined, "no code pricing for subscriptions");

  const unverified = await checkoutRoute({ ...ROUTE_BUTTON, website: { ...ROUTE_BUTTON.website, domainVerifiedAt: null, domainToken: "t" } });
  assert.equal((await unverified.post()).status, 409, "an unverified domain sells no subscriptions either");

  const status = await route.GET(new Request("https://quickpay.example/api/checkout-session?website_id=web_1&session_id=cs_live_a1B2c3D4e5F6g7H8i9J0"));
  const returned = await status.json();
  assert.equal(returned.mode, "subscription");
  assert.equal(returned.manage_url, "https://billing.stripe.com/p/login/test_1", "the paid return gets the manage link");
});

test("recurring products take a month or year interval, a trial and a grace period up to 30 days, and never pay what you want", () => {
  assert.deepEqual(plain(lib.parseRecurringInput({ interval: "month", trialDays: 7, graceDays: 5 })), { data: { interval: "month", trialDays: 7, graceDays: 5 } });
  assert.deepEqual(plain(lib.parseRecurringInput({})), { data: { interval: null, trialDays: null, graceDays: 3 } }, "one-time by default");
  assert.deepEqual(plain(lib.parseRecurringInput({ interval: "year", trialDays: 0 })).data.trialDays, null);
  assert.match(lib.parseRecurringInput({ interval: "week" }).error, /once, every month or every year/);
  assert.match(lib.parseRecurringInput({ interval: "month", trialDays: 31 }).error, /free trial/);
  assert.match(lib.parseRecurringInput({ interval: "month", graceDays: -1 }).error, /grace period/);
  assert.match(lib.parseRecurringInput({ interval: "month", graceDays: 1.5 }).error, /grace period/);
  assert.equal(lib.parseRecurringInput({ interval: "month" }, { tipped: true }).error, lib.RECURRING_WITH_TIP);
  assert.equal(lib.parseRecurringInput({}, { tipped: true, partial: true, current: { interval: "year" } }).error, lib.RECURRING_WITH_TIP, "a tip cannot be added to a subscription");
  assert.deepEqual(plain(lib.parseRecurringInput({ interval: null }, { tipped: true, partial: true, current: { interval: "year" } })), { data: { interval: null, trialDays: null } });
  assert.deepEqual(plain(lib.parseRecurringInput({ graceDays: 10 }, { partial: true, current: { interval: "month" } })), { data: { graceDays: 10 } });
});

test("subscription events go to the website handler when the metadata says website_subscription, and to the role handler otherwise", async () => {
  const w = await world();
  w.state.subs.set("sub_1", subscription("sub_1"));
  await w.send("customer.subscription.created", { id: "sub_1", object: "subscription", metadata: { ...META } });
  assert.equal(w.db.tables.websiteSubscription.length, 1, "recorded by the website handler");
  assert.deepEqual(w.roleEvents, []);

  await w.send("customer.subscription.updated", { id: "sub_r", object: "subscription", metadata: { ...ROLE_META } });
  await w.send("checkout.session.completed", { id: "cs_r", mode: "subscription", payment_status: "paid", subscription: "sub_r", metadata: { ...ROLE_META } });
  assert.deepEqual(w.roleEvents, ["customer.subscription.updated", "checkout.session.completed"]);

  // An invoice without the subscription's metadata: a recorded website subscription is matched in the database...
  w.invoice(2, { parent: { subscription_details: { subscription: "sub_1" } } });
  await w.send("invoice.paid", structuredClone(w.state.invoices.get("in_2")));
  assert.deepEqual(w.roleEvents.length, 2);
  assert.equal(w.db.tables.sale.length, 1);
  // ...and an unknown one is read from Stripe once.
  w.state.subs.set("sub_r2", subscription("sub_r2", { metadata: { ...ROLE_META } }));
  await w.send("invoice.paid", { id: "in_r2", status: "paid", parent: { subscription_details: { subscription: "sub_r2" } } });
  assert.equal(w.roleEvents.at(-1), "invoice.paid");
  assert.ok(w.calls.some(([name, id]) => name === "subscriptions.retrieve" && id === "sub_r2"));
  assert.equal(w.db.tables.websiteSubscription.length, 1);
});

test("the first paid invoice records the subscription and one sale with the platform fee, and sends subscription.created with access", async () => {
  const w = await world();
  assert.equal((await w.subscribe()).status, 200);
  const row = w.row();
  assert.equal(row.status, "active");
  assert.equal(row.sellerId, "seller_1");
  assert.equal(row.buttonId, "btn_1");
  assert.equal(row.customerEmail, "buyer@example.test");
  assert.equal(w.db.tables.sale.length, 1);
  const sale = w.db.tables.sale[0];
  assert.equal(sale.source, "WEBSITE");
  assert.equal(sale.websiteId, "web_1");
  assert.equal(sale.buttonId, "btn_1");
  assert.equal(sale.websiteSubscriptionId, row.id);
  assert.equal(sale.invoiceId, "in_1");
  assert.equal(sale.paymentIntentId, "pi_1");
  assert.equal(sale.applicationFeeAmount, 45);
  assert.equal(Number(sale.amount), 9.99);
  assert.equal(sale.currency, "EUR");

  const created = w.events("subscription.created");
  assert.equal(created.length, 1);
  assert.equal(created[0].url, "https://shop.example/hook");
  assert.equal(created[0].delivery.dedupeKey, "subscription.created:sub_1");
  const data = created[0].data;
  assert.equal(data.subscription_id, row.id);
  assert.equal(data.website_id, "web_1");
  assert.equal(data.button_id, "btn_1");
  assert.equal(data.customer_email, "buyer@example.test");
  assert.equal(data.status, "active");
  assert.equal(data.interval, "month");
  assert.equal(data.amount, 9.99);
  assert.equal(data.currency, "EUR");
  assert.equal(data.access.active, true);
  const periodEnd = new Date(data.current_period_end).getTime();
  assert.equal(new Date(data.access.until).getTime(), periodEnd + 3 * DAY_MS, "access runs to the period end plus the grace period");
  assert.equal(data.manage_url, "https://billing.stripe.com/p/login/test_1");
  assert.equal(w.events("subscription.renewed").length, 0, "the first payment is told by subscription.created");

  const portal = w.calls.find(([name]) => name === "billingPortal.configurations.create");
  assert.equal(portal[2], "acct_1", "the portal lives on the seller's account");
  assert.equal(portal[1].login_page.enabled, true);
  assert.equal(portal[1].features.subscription_cancel.mode, "at_period_end");
  assert.equal(portal[1].features.payment_method_update.enabled, true);
});

test("the same paid invoice, replayed or processed by two workers at once, records one sale and one renewal event", async () => {
  const w = await world();
  await w.subscribe();
  const sub = w.state.subs.get("sub_1");
  sub.items.data[0].current_period_start += 30 * DAY;
  sub.items.data[0].current_period_end += 30 * DAY;
  const paid = w.invoice(2);
  await Promise.all([w.send("invoice.paid", structuredClone(paid)), w.send("invoice.paid", structuredClone(paid))]);
  await w.send("invoice.paid", structuredClone(paid));
  await w.checkoutCompleted();
  assert.equal(w.db.tables.sale.length, 2, "one sale per invoice");
  assert.equal(w.db.tables.sale.filter((sale) => sale.invoiceId === "in_2").length, 1);
  assert.equal(w.events("subscription.renewed").length, 1);
  assert.equal(w.events("subscription.created").length, 1);
  const renewed = w.events("subscription.renewed")[0];
  assert.equal(renewed.data.invoice_id, "in_2");
  assert.equal(renewed.data.sale_id, w.db.tables.sale.find((sale) => sale.invoiceId === "in_2").id);
  assert.equal(renewed.delivery.saleId, renewed.data.sale_id);
});

test("a trial records the subscription as trialing with no sale; the first real payment renews it", async () => {
  const w = await world({ trialDays: 14 });
  const start = unix() - 60;
  w.state.subs.set("sub_1", subscription("sub_1", { status: "trialing", trial_end: start + 14 * DAY, start, days: 14 }));
  w.invoice(1, { amount_paid: 0, amount_due: 0, total: 0, pi: null });
  await w.checkoutCompleted({ payment_status: "no_payment_required" });
  assert.equal(w.row().status, "trialing");
  assert.equal(w.db.tables.sale.length, 0, "a trial start is not a sale");
  const created = w.events("subscription.created");
  assert.equal(created.length, 1);
  assert.equal(created[0].data.state, "trialing");
  assert.equal(created[0].data.access.active, true);
  assert.ok(created[0].data.trial_end);

  const sub = w.state.subs.get("sub_1");
  Object.assign(sub, { status: "active" });
  sub.items.data[0].current_period_start = start + 14 * DAY;
  sub.items.data[0].current_period_end = start + 44 * DAY;
  await w.send("invoice.paid", structuredClone(w.invoice(2)));
  assert.equal(w.db.tables.sale.length, 1);
  assert.equal(w.events("subscription.renewed").length, 1);
  assert.equal(w.row().status, "active");
});

test("a failed renewal is past due with access for the grace period, then access ends once, and a late payment brings it back", async () => {
  const w = await world({ graceDays: 3 });
  await w.subscribe();
  const sub = w.state.subs.get("sub_1");
  const paidThrough = sub.items.data[0].current_period_end;
  // Stripe moves the period on when it creates the renewal, whether or not it is paid.
  Object.assign(sub, { status: "past_due" });
  sub.items.data[0].current_period_start = paidThrough;
  sub.items.data[0].current_period_end = paidThrough + 30 * DAY;
  const failed = w.invoice(2, { status: "open", amount_paid: 0, attempt_count: 1, next_payment_attempt: paidThrough + DAY });
  await w.send("invoice.payment_failed", structuredClone(failed));
  await w.send("invoice.payment_failed", structuredClone(failed));
  const notices = w.events("subscription.payment_failed");
  assert.equal(notices.length, 1, "once per failed attempt");
  assert.equal(notices[0].data.status, "past_due");
  assert.equal(notices[0].data.attempt_count, 1);
  assert.equal(notices[0].data.access.active, true, "access continues in the grace period");
  assert.equal(new Date(notices[0].data.access.until).getTime(), (paidThrough + 3 * DAY) * 1000, "from the end of the paid period");

  // The grace period has not ended: nothing to end.
  assert.equal(await w.sync.sweepEndedAccess({ now: new Date((paidThrough + 2 * DAY) * 1000) }), 0);
  assert.equal(lib.websiteSubscriptionState(w.row(), new Date((paidThrough + 2 * DAY) * 1000)), "grace");
  // Past it: access ends, told once however often the sweep runs.
  const after = new Date((paidThrough + 4 * DAY) * 1000);
  assert.equal(await w.sync.sweepEndedAccess({ now: after }), 1);
  assert.equal(await w.sync.sweepEndedAccess({ now: after }), 0);
  assert.equal(lib.websiteSubscriptionState(w.row(), after), "past_due");
  const ended = w.events("subscription.ended");
  assert.equal(ended.length, 1);
  assert.equal(ended[0].data.access.active, false);
  assert.equal(ended[0].data.access.until, null);

  // The buyer pays late: access is back, and its next end is told again.
  Object.assign(sub, { status: "active" });
  const late = w.invoice(2, { status: "paid", amount_paid: 999, attempt_count: 2 });
  await w.send("invoice.paid", structuredClone(late));
  assert.equal(w.events("subscription.renewed").length, 1);
  assert.equal(w.row().accessEndedAt, null);
  assert.equal(w.events("subscription.renewed")[0].data.access.active, true);
});

test("cancel at period end keeps access to the period end, resume brings renewal back, and deletion ends access", async () => {
  const w = await world();
  await w.subscribe();
  const sub = w.state.subs.get("sub_1");
  const periodEnd = sub.items.data[0].current_period_end;

  await w.updated({ cancel_at_period_end: true });
  await w.updated({ cancel_at_period_end: true });
  let updates = w.events("subscription.updated");
  assert.equal(updates.length, 1, "a replayed update sends nothing new");
  assert.deepEqual(updates[0].data.changes, ["cancel_scheduled"]);
  assert.equal(updates[0].data.state, "canceling");
  assert.equal(new Date(updates[0].data.access.until).getTime(), periodEnd * 1000, "no grace period after a scheduled cancellation");

  await w.updated({ cancel_at_period_end: false });
  updates = w.events("subscription.updated");
  assert.equal(updates.length, 2);
  assert.deepEqual(updates[1].data.changes, ["cancel_resumed"]);
  assert.equal(new Date(updates[1].data.access.until).getTime(), (periodEnd + 3 * DAY) * 1000);

  await w.updated({ cancel_at_period_end: true });
  assert.equal(w.events("subscription.updated").length, 3, "scheduling again is a new change");

  Object.assign(sub, { status: "canceled", canceled_at: unix(), ended_at: unix() });
  await w.send("customer.subscription.deleted", structuredClone(sub));
  await w.send("customer.subscription.deleted", structuredClone(sub));
  assert.equal(w.events("subscription.canceled").length, 1);
  assert.equal(w.events("subscription.ended").length, 1);
  assert.equal(w.events("subscription.ended")[0].data.access.active, false);
  assert.equal(w.row().status, "canceled");
  assert.equal(lib.websiteSubscriptionState(w.row()), "ended");
});

test("a price change is told as subscription.updated with what changed", async () => {
  const w = await world();
  await w.subscribe();
  const sub = w.state.subs.get("sub_1");
  sub.items.data[0].price = { unit_amount: 9900, currency: "eur", recurring: { interval: "year" } };
  await w.updated({});
  const update = w.events("subscription.updated")[0];
  assert.deepEqual(update.data.changes, ["price"]);
  assert.equal(update.data.interval, "year");
  assert.equal(update.data.amount, 99);
});

test("a refunded subscription invoice ends access; refund and cancel refunds the newest invoice and cancels", async () => {
  const w = await world();
  await w.subscribe();
  const sale = w.db.tables.sale[0];
  sale.refundedAt = new Date();
  await w.sync.websiteSubscriptionSaleChanged(sale.id);
  assert.equal(w.events("subscription.ended").length, 1, "the refunded invoice gave the access");
  assert.equal(lib.accessOf(w.row()).active, false);

  const w2 = await world();
  await w2.subscribe();
  const result = await w2.manage.changeWebsiteSubscription(w2.row(), "refund_and_cancel");
  assert.equal(result.refunded, w2.db.tables.sale[0].id);
  const refund = w2.calls.find(([name]) => name === "refunds.create");
  assert.deepEqual(refund.slice(1, 4), ["pi_1", "acct_1", `sale-refund-${w2.db.tables.sale[0].id}`]);
  assert.ok(w2.calls.some(([name, id, account]) => name === "subscriptions.cancel" && id === "sub_1" && account === "acct_1"));
  assert.equal(w2.row().status, "canceled");
  assert.equal(w2.events("subscription.canceled").length, 1);
  assert.equal(w2.events("subscription.ended").length, 1);

  const ended = await w2.manage.changeWebsiteSubscription(w2.row(), "cancel_now");
  assert.equal(ended.status, 409, "an ended subscription cannot be changed");
});

test("seller actions schedule and withdraw a cancellation on the seller's account", async () => {
  const w = await world();
  await w.subscribe();
  await w.manage.changeWebsiteSubscription(w.row(), "cancel_at_period_end");
  assert.equal(w.row().cancelAtPeriodEnd, true);
  assert.deepEqual(w.calls.filter(([name]) => name === "subscriptions.update").map((call) => plain(call[2])), [{ cancel_at_period_end: true }]);
  await w.manage.changeWebsiteSubscription(w.row(), "resume");
  assert.equal(w.row().cancelAtPeriodEnd, false);
  assert.deepEqual(w.events("subscription.updated").map((item) => item.data.changes[0]), ["cancel_scheduled", "cancel_resumed"]);
  const url = await w.portal.portalSessionUrl(w.row(), { returnUrl: "https://quickpay.example/dash" });
  assert.equal(url, "https://billing.stripe.com/p/session/test_1");
  const session = w.calls.find(([name]) => name === "billingPortal.sessions.create");
  assert.equal(session[1].customer, "cus_1");
  assert.equal(session[1].configuration, "bpc_1");
  assert.equal(session[2], "acct_1");
});

test("subscriptions quickpay did not open, or whose metadata points elsewhere, are never recorded", async () => {
  const w = await world();
  w.state.subs.set("sub_1", subscription("sub_1", { application: "ca_other" }));
  await w.send("customer.subscription.created", { id: "sub_1", object: "subscription", metadata: { ...META } });
  assert.equal(w.db.tables.websiteSubscription.length, 0, "another platform's subscription");

  w.state.subs.set("sub_2", subscription("sub_2", { metadata: { ...META, website_id: "web_other" } }));
  await w.send("customer.subscription.created", { id: "sub_2", object: "subscription", metadata: { ...META } });
  w.db.tables.website.push({ id: "web_3", ownerId: "seller_3", webhookUrl: null });
  w.state.subs.set("sub_3", subscription("sub_3", { metadata: { ...META, website_id: "web_3" } }));
  await w.send("customer.subscription.created", { id: "sub_3", object: "subscription", metadata: { ...META } });
  assert.equal(w.db.tables.websiteSubscription.length, 0, "a website that is not the seller's");
  assert.equal(w.sent.length, 0);
});

test("the platform fee of each renewal follows the seller's plan at that moment", async () => {
  const w = await world();
  await w.subscribe();
  w.db.tables.user[0].feePercentOverride = 2;
  await w.send("invoice.created", { id: "in_9", object: "invoice", status: "draft", amount_due: 999, application_fee_amount: 45, parent: { subscription_details: { subscription: "sub_1", metadata: { ...META } } } });
  const update = w.calls.find(([name]) => name === "subscriptions.update");
  assert.deepEqual(plain(update[2]), { application_fee_percent: 2 });
  const invoiceUpdate = w.calls.find(([name]) => name === "invoices.update");
  assert.equal(invoiceUpdate[2].application_fee_amount, 20);
});

test("the daily backstop records a completed checkout whose webhooks never arrived, once, with its paid invoices", async () => {
  const w = await world();
  w.state.subs.set("sub_1", subscription("sub_1"));
  w.invoice(1);
  w.state.sessions.push({ id: "cs_1", mode: "subscription", status: "complete", subscription: "sub_1", metadata: { ...META } });
  w.state.sessions.push({ id: "cs_r", mode: "subscription", status: "complete", subscription: "sub_r", metadata: { ...ROLE_META } });
  const first = await w.sync.reconcileWebsiteSubscriptions();
  assert.equal(first.recorded, 1);
  assert.equal(w.db.tables.websiteSubscription.length, 1);
  assert.equal(w.db.tables.sale.length, 1);
  const second = await w.sync.reconcileWebsiteSubscriptions();
  assert.equal(second.recorded, 0);
  assert.equal(w.db.tables.sale.length, 1);
  assert.equal(w.events("subscription.created").length, 1);
});

test("access follows the status, the grace period, a scheduled cancellation and refunds", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const start = unix(new Date("2026-05-20T00:00:00Z"));
  const end = start + 30 * DAY;
  const sub = (patch) => subscription("sub_x", { start, days: 30, ...patch });
  assert.equal(lib.stripeAccessUntil(sub({}), { graceDays: 3 }).getTime(), (end + 3 * DAY) * 1000);
  assert.equal(lib.stripeAccessUntil(sub({ status: "trialing" }), { graceDays: 0 }).getTime(), end * 1000);
  assert.equal(lib.stripeAccessUntil(sub({ cancel_at_period_end: true }), { graceDays: 3 }).getTime(), end * 1000);
  assert.equal(lib.stripeAccessUntil(sub({ cancel_at: start + 10 * DAY }), { graceDays: 3 }).getTime(), (start + 10 * DAY) * 1000);
  assert.equal(lib.stripeAccessUntil(sub({ status: "past_due" }), { graceDays: 5 }).getTime(), (start + 5 * DAY) * 1000);
  for (const status of ["unpaid", "paused", "incomplete", "canceled", "incomplete_expired"]) {
    assert.equal(lib.stripeAccessUntil(sub({ status }), { graceDays: 3 }), null, status);
  }
  const future = new Date("2026-07-01T00:00:00Z");
  const past = new Date("2026-05-25T00:00:00Z");
  assert.equal(lib.nextAccessUntil({ previous: past, fromStripe: future, now }), future);
  assert.equal(lib.nextAccessUntil({ previous: future, fromStripe: future, revoked: true, now }), now, "a refund ends access now");
  assert.equal(lib.nextAccessUntil({ previous: past, fromStripe: null, now }), past, "an end in the past stays put");
  assert.equal(lib.nextAccessUntil({ previous: null, fromStripe: null, now }), null, "never had access");

  assert.deepEqual(plain(lib.accessOf({ status: "active", accessUntil: future }, now)), { active: true, until: future.toISOString() });
  assert.deepEqual(plain(lib.accessOf({ status: "active", accessUntil: past }, now)), { active: false, until: null });
  assert.deepEqual(plain(lib.accessOf({ status: "canceled", accessUntil: future }, now)), { active: false, until: null });
  assert.equal(lib.websiteSubscriptionState({ status: "active", cancelAtPeriodEnd: true }), "canceling");
  assert.equal(lib.websiteSubscriptionState({ status: "past_due", accessUntil: future }, now), "grace");
  assert.equal(lib.websiteSubscriptionState({ status: "past_due", accessUntil: past }, now), "past_due");
  assert.equal(lib.websiteSubscriptionState({ status: "trialing" }), "trialing");

  const payload = lib.subscriptionPayload(
    { id: "wsub_1", stripeSubscriptionId: "sub_1", websiteId: "web_1", buttonId: null, productName: "Pro", customerEmail: "a@b.c", status: "active", interval: "month", amount: "9.99", currency: "EUR", cancelAtPeriodEnd: false, currentPeriodEnd: future, accessUntil: future },
    { manageUrl: "https://billing.stripe.com/p/login/x", now }
  );
  assert.deepEqual(plain(payload.access), { active: true, until: future.toISOString() });
  assert.equal(payload.amount, 9.99);
  assert.deepEqual([...lib.SUBSCRIPTION_WEBHOOK_EVENTS].sort(), [
    "subscription.canceled",
    "subscription.created",
    "subscription.ended",
    "subscription.payment_failed",
    "subscription.renewed",
    "subscription.updated",
  ]);
});

test("MRR counts paying subscriptions by currency, yearly ones as a twelfth, and leaves trials and ended ones out", () => {
  const mrr = lib.mrrByCurrency([
    { status: "active", interval: "month", amount: 10, currency: "EUR" },
    { status: "past_due", interval: "year", amount: 120, currency: "EUR" },
    { status: "trialing", interval: "month", amount: 10, currency: "EUR" },
    { status: "canceled", interval: "month", amount: 10, currency: "EUR" },
    { status: "active", interval: "month", amount: 25, currency: "PLN" },
  ]);
  assert.deepEqual(plain(mrr), [
    { currency: "EUR", amount: 20, count: 2 },
    { currency: "PLN", amount: 25, count: 1 },
  ]);
});

test("the end of access that could not be told is told by the next sweep", async () => {
  let away = false;
  const w = await world({ deliverFails: (event) => away && event === "subscription.ended" });
  await w.subscribe();
  const later = new Date(new Date(w.row().accessUntil).getTime() + 1000);
  away = true;
  assert.equal(await w.sync.sweepEndedAccess({ now: later }), 0);
  assert.equal(w.row().accessEndedAt, null, "the mark is taken back");
  away = false;
  assert.equal(await w.sync.sweepEndedAccess({ now: later }), 1);
  assert.equal(await w.sync.sweepEndedAccess({ now: later }), 0);
  assert.equal(w.events("subscription.ended").length, 1);
});

test("refund and cancel never reaches back to an older payment once the newest one was refunded", async () => {
  const w = await world();
  await w.subscribe();
  const [sale] = w.db.tables.sale;
  w.db.tables.sale.push({ ...sale, id: "sale_old", paymentIntentId: "pi_old", createdAt: new Date(new Date(sale.createdAt).getTime() - 86_400_000) });
  sale.refundedAt = new Date();
  const result = await w.manage.changeWebsiteSubscription(w.row(), "refund_and_cancel");
  assert.equal(result.refunded, null);
  assert.equal(w.calls.filter(([name]) => name === "refunds.create").length, 0);
  assert.equal(w.row().status, "canceled");
});

test("a long backlog is worked on in turns, so failing entries at the front never hold back the rest", async () => {
  const { sync } = await world();
  const list = Array.from({ length: 7 }, (_, index) => index);
  assert.deepEqual(plain(sync.turnOf(list.slice(0, 3), 3, new Date(0))), [0, 1, 2]);
  const seen = [0, 1, 2].flatMap((turn) => plain(sync.turnOf(list, 3, new Date(turn * 6 * 60 * 60 * 1000))));
  assert.deepEqual(seen, list);
});
