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
