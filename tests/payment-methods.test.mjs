import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const methods = () => loadModule("src/lib/payment-methods.js", {}, { URL });

function quiet() {
  const saved = console.error;
  console.error = () => {};
  return () => {
    console.error = saved;
  };
}

test("only public https hosts are registered for wallets", async () => {
  const { walletDomain } = await methods();
  assert.equal(walletDomain("https://shop.example"), "shop.example");
  assert.equal(walletDomain("https://Shop.Example:8443"), "shop.example");
  for (const origin of ["http://shop.example", "https://localhost:3000", "http://localhost:3000", "https://127.0.0.1", "https://[::1]", "https://app.localhost", "nope", null]) {
    assert.equal(walletDomain(origin), null, String(origin));
  }
});

test("a website domain is registered on the seller's account once and remembered", async () => {
  const { ensurePaymentMethodDomain } = await methods();
  const calls = [];
  let existing = [];
  const stripe = {
    paymentMethodDomains: {
      list: async (params, options) => {
        calls.push(["list", params, options]);
        return { data: existing };
      },
      create: async (params, options) => {
        calls.push(["create", params, options]);
        return { id: "pmd_1" };
      },
    },
  };

  assert.equal(await ensurePaymentMethodDomain(stripe, "acct_1", "https://shop.example", 1_000), "shop.example");
  assert.deepEqual(calls.map(([kind]) => kind), ["list", "create"]);
  assert.deepEqual({ ...calls[0][1] }, { domain_name: "shop.example", limit: 1 });
  assert.equal(calls[1][2].stripeAccount, "acct_1");
  assert.equal(calls[1][2].idempotencyKey, "pm-domain:acct_1:shop.example");
  assert.ok(calls[1][2].timeout > 0);

  await ensurePaymentMethodDomain(stripe, "acct_1", "https://shop.example", 2_000);
  assert.equal(calls.length, 2, "a remembered domain makes no Stripe call");

  existing = [{ id: "pmd_1", domain_name: "other.example", enabled: false }];
  await ensurePaymentMethodDomain(stripe, "acct_1", "https://other.example", 2_000);
  assert.deepEqual(calls.slice(2).map(([kind]) => kind), ["list"], "an existing domain, even one the seller disabled, is left alone");

  assert.equal(await ensurePaymentMethodDomain(stripe, "acct_1", "http://localhost:3000"), null);
  assert.equal(await ensurePaymentMethodDomain({}, "acct_1", "https://shop.example"), null);
  assert.equal(calls.length, 3);
});

test("a Stripe failure never blocks the checkout and is retried later", async () => {
  const { ensurePaymentMethodDomain } = await methods();
  let lists = 0;
  const stripe = {
    paymentMethodDomains: {
      list: async () => {
        lists += 1;
        throw Object.assign(new Error("down"), { code: "api_error" });
      },
    },
  };
  const restore = quiet();
  try {
    assert.equal(await ensurePaymentMethodDomain(stripe, "acct_2", "https://shop.example", 0), null);
    assert.equal(await ensurePaymentMethodDomain(stripe, "acct_2", "https://shop.example", 60_000), null);
    assert.equal(lists, 1);
    await ensurePaymentMethodDomain(stripe, "acct_2", "https://shop.example", 11 * 60_000);
    assert.equal(lists, 2);
  } finally {
    restore();
  }
});

test("the return check only tells the embed the status of its own website's checkout", async () => {
  const retrieved = [];
  const sessions = {
    cs_test_paid12345: { status: "complete", payment_status: "paid", metadata: { website_id: "web_1", button_id: "btn_1" }, customer_details: { email: "buyer@example.com" } },
    cs_test_other1234: { status: "complete", payment_status: "paid", metadata: { website_id: "web_2", button_id: "btn_9" } },
  };
  const route = await loadModule("src/app/api/checkout-session/route.js", {
    "@/lib/guilds": { chargesEnabled: async () => true },
    "@/lib/prisma": {
      prisma: { website: { findUnique: async ({ where }) => (where.id === "web_1" ? { owner: { stripeAccountId: "acct_1" } } : null) } },
    },
    "@/lib/stripe": {
      getStripe: () => ({
        checkout: {
          sessions: {
            retrieve: async (id, _params, options) => {
              retrieved.push([id, options.stripeAccount]);
              if (!sessions[id]) throw Object.assign(new Error("No such checkout.session"), { statusCode: 404, code: "resource_missing" });
              return sessions[id];
            },
          },
        },
      }),
      isStripeConfigured: () => true,
      platformApplicationId: () => "ca_1",
    },
    "@/lib/fees": { feePercentForUser: () => 5, applicationFee: () => 50 },
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true, count: 1 }), clientIp: () => "203.0.113.9", networkKey: (value) => value, tooManyRequests: () => new Response(null, { status: 429 }) },
    "@/lib/origin": { normaliseOrigin: (value) => value },
    "@/lib/currencies": { toMinorUnits: (a) => Math.round(a * 100), fromMinorUnits: (a) => a / 100, MIN_CHARGE_MINOR: 200 },
    "@/lib/legal-flag": { buyerLegalLinks: () => null },
    "@/lib/checkout-theme": { stripeBranding: () => null },
    "@/lib/locales": { stripeLocale: () => "en" },
  }, { process: { env: {} }, URL, Math });
  const get = (query) => route.GET(new Request(`https://quickpay.test/api/checkout-session?${query}`));

  const paid = await get("website_id=web_1&session_id=cs_test_paid12345");
  assert.equal(paid.status, 200);
  assert.equal(paid.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual({ ...(await paid.json()) }, { error: false, status: "complete", payment_status: "paid", button_id: "btn_1" });
  assert.deepEqual([...retrieved[0]], ["cs_test_paid12345", "acct_1"]);

  assert.equal((await get("website_id=web_1&session_id=cs_test_other1234")).status, 404, "another website's checkout");
  assert.equal((await get("website_id=web_1&session_id=cs_test_missing12")).status, 404);
  assert.equal((await get("website_id=web_404&session_id=cs_test_paid12345")).status, 404);
  for (const query of ["website_id=web_1", "website_id=web_1&session_id=pi_123", "website_id=web_1&session_id=cs_test_a%2Fb12345678", "session_id=cs_test_paid12345"]) {
    assert.equal((await get(query)).status, 400, query);
  }
});
