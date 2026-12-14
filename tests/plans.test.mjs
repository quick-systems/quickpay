import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const plans = await loadModule("src/lib/plans.js", {}, { Intl, Math, JSON, URL });
const billing = await loadModule("src/lib/plan-billing.js", {});
const plain = (value) => JSON.parse(JSON.stringify(value));

test("each plan has the approved fee, and a seller's own rate always wins", () => {
  assert.equal(plans.feePercentForUser({ accountType: "BASIC" }), 5);
  assert.equal(plans.feePercentForUser({ accountType: "PRO" }), 1.5);
  assert.equal(plans.feePercentForUser({ accountType: "NETWORK" }), 0);
  assert.equal(plans.feePercentForUser("PRO"), 1.5);
  assert.equal(plans.feePercentForUser(null), 5);
  assert.equal(plans.feePercentForUser({ accountType: "NETWORK", feePercentOverride: "2.5" }), 2.5);
  assert.equal(plans.feePercentForUser({ accountType: "BASIC", feePercentOverride: 0 }), 0);
  assert.equal(plans.feePercentForUser({ accountType: "PRO", feePercentOverride: null }), 1.5);
});

test("fees and prices come from the environment when set, with the approved defaults otherwise", () => {
  const vars = { PLAN_FEE_PERCENT_PRO: "2", PLAN_PRICE_NETWORK_PLN: "99", PLAN_PRICE_PRO_EUR: "nope", PLAN_FEE_PERCENT_NETWORK: "" };
  assert.equal(plans.feePercentForUser({ accountType: "PRO" }, vars), 2);
  assert.equal(plans.feePercentForUser({ accountType: "NETWORK" }, vars), 0);
  assert.equal(plans.planPrice("NETWORK", "PLN", vars), 99);
  assert.equal(plans.planPrice("PRO", "EUR", vars), 12);
  const catalog = plans.planCatalog({});
  assert.deepEqual(plain(catalog.PRO.prices), { PLN: 49, EUR: 12, USD: 12 });
  assert.deepEqual(plain(catalog.NETWORK.prices), { PLN: 119, EUR: 29, USD: 29 });
  assert.equal(plans.formatPlanPrice("PRO", "USD"), "$12");
  assert.equal(plans.formatPlanPrice("NETWORK", "EUR"), "€29");
  assert.equal(plans.formatPlanPrice("NETWORK", "PLN"), "119 PLN");
  assert.equal(plans.formatPercent(1.5), "1.5%");
});

test("plans gate shops, sales history, Pro themes and custom domains", () => {
  assert.deepEqual([plans.shopLimitFor("BASIC"), plans.shopLimitFor("PRO"), plans.shopLimitFor("NETWORK")], [10, 10, null]);
  assert.deepEqual([plans.analyticsDaysFor("BASIC"), plans.analyticsDaysFor("PRO"), plans.analyticsDaysFor("NETWORK")], [30, 90, 365]);
  assert.deepEqual([plans.hasProThemes("BASIC"), plans.hasProThemes("PRO"), plans.hasProThemes("NETWORK")], [false, true, true]);
  const catalog = plans.planCatalog({});
  assert.deepEqual([catalog.BASIC.customDomain, catalog.PRO.customDomain, catalog.NETWORK.customDomain], [false, true, true]);
  assert.deepEqual([catalog.BASIC.prioritySupport, catalog.PRO.prioritySupport, catalog.NETWORK.prioritySupport], [false, false, true]);
  assert.equal(plans.planOf("something"), "BASIC");
  assert.equal(plans.planFromKey("network"), "NETWORK");
  assert.equal(plans.planFromKey("basic"), null);
  assert.equal(plans.isPaidPlan({ accountType: "NETWORK" }), true);
});

test("the plan currency is picked from the locale: PLN in Poland, EUR in the euro area, USD elsewhere", () => {
  const cases = {
    pl: "PLN", "pl-PL": "PLN", "en-PL": "PLN", de: "EUR", "de-AT": "EUR", "fr-FR": "EUR", "en-IE": "EUR", "bg-BG": "EUR",
    "nl-BE": "EUR", "en-US": "USD", "en-GB": "USD", "de-CH": "USD", ja: "USD", "": "USD", "pt-BR": "USD", es_ES: "EUR",
  };
  for (const [locale, currency] of Object.entries(cases)) assert.equal(plans.currencyForLocale(locale), currency, locale);
  assert.equal(plans.currencyForAcceptLanguage("pl-PL,pl;q=0.9,en;q=0.8"), "PLN");
  assert.equal(plans.currencyForAcceptLanguage(null), "USD");
  assert.equal(plans.planCurrency("eur"), "EUR");
  assert.equal(plans.planCurrency("GBP"), null);
});

test("subscriptions map to plans, and Pro sold before Network keeps working as Pro", () => {
  const sub = (price, metadata = {}) => ({ metadata, items: { data: [{ price }] } });
  assert.equal(billing.planOfSubscription(sub({ id: "p1", lookup_key: "quicksystems_network_monthly_pln" })), "NETWORK");
  assert.equal(billing.planOfSubscription(sub({ id: "p2", lookup_key: "quicksystems_pro_monthly_eur" })), "PRO");
  assert.equal(billing.planOfSubscription(sub({ id: "p3", lookup_key: null, metadata: { quicksystems_plan: "network" } })), "NETWORK");
  assert.equal(billing.planOfSubscription(sub({ id: "p4", lookup_key: "quickshop_pro_monthly" })), "PRO");
  assert.equal(billing.planOfSubscription(sub({ id: "p5", lookup_key: "quickpay_pro_monthly" })), "PRO");
  assert.equal(billing.planOfSubscription(sub({ id: "price_owner" }), { STRIPE_PRO_PRICE_ID: "price_owner" }), "PRO");
  assert.equal(billing.planOfSubscription(sub({ id: "price_dashboard" }, { userId: "user_1" })), "PRO");
  assert.equal(billing.planOfSubscription(sub({ id: "price_other" })), null);
  assert.equal(billing.subscriptionApp({ metadata: { app: "quickshop" } }), "quickshop");
  assert.equal(billing.subscriptionApp(sub({ lookup_key: "quickshop_pro_monthly" })), "quickshop");
  assert.equal(billing.subscriptionApp({ metadata: { app: "quickpay" } }), "quickpay");
});

function priceStripe(existing = []) {
  const log = [];
  const prices = [...existing];
  const stripe = {
    products: {
      retrieve: async (id) => {
        log.push(["products.retrieve", id]);
        throw Object.assign(new Error("missing"), { code: "resource_missing" });
      },
      create: async (params, options) => {
        log.push(["products.create", params, options]);
        return { id: params.id };
      },
    },
    prices: {
      list: async (params) => {
        log.push(["prices.list", params]);
        return { data: prices.filter((price) => params.lookup_keys.includes(price.lookup_key) && price.active) };
      },
      create: async (params, options) => {
        log.push(["prices.create", params, options]);
        if (params.transfer_lookup_key) for (const price of prices) if (price.lookup_key === params.lookup_key) price.lookup_key = null;
        const price = { id: `price_${prices.length + 1}`, active: true, recurring: { interval: "month", interval_count: 1 }, ...params };
        prices.push(price);
        return price;
      },
    },
    billingPortal: {
      configurations: {
        retrieve: async (id) => {
          log.push(["portal.retrieve", id]);
          return { id, active: true };
        },
        list: async () => ({ data: [] }),
        create: async (params, options) => {
          log.push(["portal.create", params, options]);
          return { id: "bpc_1", ...params };
        },
      },
      sessions: {
        create: async (params) => {
          log.push(["portal.session", params]);
          return { url: "https://billing.stripe.test/session" };
        },
      },
    },
  };
  return { stripe, log, prices };
}

test("plan prices are created once per plan and currency, reused, and replaced when the amount changes", async () => {
  const fresh = await loadModule("src/lib/plan-billing.js", {});
  const { stripe, log, prices } = priceStripe();
  const id = await fresh.planPriceId(stripe, "NETWORK", "PLN");
  const create = log.find(([call]) => call === "prices.create");
  assert.deepEqual(plain(create[1]), {
    product: "quicksystems_network",
    currency: "pln",
    unit_amount: 11900,
    recurring: { interval: "month" },
    lookup_key: "quicksystems_network_monthly_pln",
    transfer_lookup_key: true,
    metadata: { quicksystems_plan: "network" },
  });
  assert.deepEqual(plain(create[2]), { idempotencyKey: "plan-price:quicksystems_network_monthly_pln:11900" });
  assert.equal(await fresh.planPriceId(stripe, "NETWORK", "PLN"), id);
  assert.equal(log.filter(([call]) => call === "prices.create").length, 1);

  const again = await loadModule("src/lib/plan-billing.js", {});
  assert.equal(await again.planPriceId(stripe, "NETWORK", "PLN"), id);
  const changed = await again.planPriceId(stripe, "NETWORK", "PLN", { PLAN_PRICE_NETWORK_PLN: "129" });
  assert.notEqual(changed, id);
  assert.equal(prices.find((price) => price.id === id).lookup_key, null);
  await assert.rejects(() => again.planPriceId(stripe, "BASIC", "PLN"));
  await assert.rejects(() => again.planPriceId(stripe, "PRO", "GBP"));
});

test("the portal lets sellers switch between Pro and Network with Stripe's proration, and the switch opens Stripe's confirmation", async () => {
  const fresh = await loadModule("src/lib/plan-billing.js", {});
  const { stripe, log } = priceStripe();
  const config = await fresh.portalConfigId(stripe, { env: {} });
  assert.equal(config, "bpc_1");
  const [, params] = log.find(([call]) => call === "portal.create");
  const update = params.features.subscription_update;
  assert.equal(update.enabled, true);
  assert.equal(update.proration_behavior, "always_invoice");
  assert.deepEqual(plain(update.products.map((row) => [row.product, row.prices.length])), [["quicksystems_pro", 3], ["quicksystems_network", 3]]);
  assert.deepEqual(plain(params.features.subscription_cancel), { enabled: true, mode: "at_period_end" });
  assert.equal(await fresh.portalConfigId(stripe, { env: { STRIPE_PORTAL_CONFIG_ID: "bpc_owner" } }), "bpc_owner");

  const subscription = { id: "sub_1", currency: "eur", items: { data: [{ id: "si_1", price: { lookup_key: "quicksystems_pro_monthly_eur" } }] } };
  const url = await fresh.planChangeUrl(stripe, { customer: "cus_1", subscription, plan: "NETWORK", returnUrl: "https://a.test/x", doneUrl: "https://a.test/x?switched=network", configuration: config });
  assert.equal(url, "https://billing.stripe.test/session");
  const [, session] = log.find(([call]) => call === "portal.session");
  assert.equal(session.flow_data.type, "subscription_update_confirm");
  const item = session.flow_data.subscription_update_confirm.items[0];
  assert.equal(item.id, "si_1");
  const network = log.filter(([call]) => call === "prices.create").find(([, p]) => p.lookup_key === "quicksystems_network_monthly_eur");
  assert.ok(network);
  assert.equal(session.flow_data.after_completion.redirect.return_url, "https://a.test/x?switched=network");
  await assert.rejects(() => fresh.planChangeUrl(stripe, { customer: "cus_1", subscription: { ...subscription, currency: "gbp" }, plan: "PRO" }));
});

test("platform documents name the issuer from the legal documents, with the VAT exemption and no VAT number", async () => {
  const issuer = await loadModule("src/lib/issuer.js", {});
  const lines = issuer.issuerLines({});
  assert.equal(lines[0], "Wystawca / Issuer: Karolina Kotecka, Dmosin 77A, 95-061 Dmosin, województwo łódzkie, Polska");
  assert.match(lines[1], /^Zwolniony z VAT na podstawie art\. 113 ust\. 1 ustawy o VAT\./);
  assert.match(lines[2], /działalność nierejestrowana|Działalność nierejestrowana/);
  assert.doesNotMatch(issuer.issuerFooter({}), /NIP\s*[:\d]|PESEL|VAT ID|\b\d{10}\b/);
  const custom = issuer.issuerLines({ ISSUER_NAME: "  Jan  Nowak ", ISSUER_ADDRESS: "ul. Prosta 1, 00-001 Warszawa", ISSUER_VAT_NOTE: "Note A", ISSUER_ACTIVITY_NOTE: "Note B" });
  assert.deepEqual(plain(custom), ["Wystawca / Issuer: Jan Nowak, ul. Prosta 1, 00-001 Warszawa", "Note A", "Note B"]);

  const updates = [];
  const stripe = {
    customers: {
      retrieve: async (id) => ({ id, invoice_settings: { footer: id === "cus_done" ? issuer.issuerFooter({}) : "old" } }),
      update: async (id, params) => updates.push([id, params]),
    },
  };
  assert.equal(await issuer.ensureIssuerFooter(stripe, "cus_old", {}), true);
  assert.equal(await issuer.ensureIssuerFooter(stripe, "cus_done", {}), false);
  assert.deepEqual(plain(updates), [["cus_old", { invoice_settings: { footer: issuer.issuerFooter({}) } }]]);
});
