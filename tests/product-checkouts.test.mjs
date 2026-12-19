import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule, workspaceFromSession } from "./helpers.mjs";

const api = {
  ok: (data, init) => Response.json({ error: false, ...data }, init),
  fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
};

const future = () => new Date(Date.now() + 3600_000);

function payLinkWorld({ links, paid = [], sessions = {}, sellers = { seller_1: "acct_1" }, configured = true }) {
  const calls = [];
  const marked = [];
  const prisma = {
    payLink: {
      findMany: async ({ where }) =>
        links.filter((l) => l.productId === where.productId && where.status.in.includes(l.status) && l.expiresAt > where.expiresAt.gt),
      findFirst: async ({ where }) => links.find((l) => l.id === where.id && where.status.in.includes(l.status)) ?? null,
      updateMany: async ({ where, data }) => {
        const link = links.find((l) => l.id === where.id && where.status.in.includes(l.status));
        if (!link) return { count: 0 };
        Object.assign(link, data);
        marked.push(link.id);
        return { count: 1 };
      },
    },
    sale: { findMany: async ({ where }) => paid.filter((id) => where.payLinkId.in.includes(id)).map((payLinkId) => ({ payLinkId })) },
    user: {
      findMany: async ({ where }) =>
        where.id.in.filter((id) => id in sellers).map((id) => ({ id, stripeAccountId: sellers[id] })),
    },
    discountCode: { updateMany: async () => ({ count: 1 }) },
  };
  const stripe = {
    checkout: {
      sessions: {
        expire: async (id, params, options) => {
          calls.push([id, options.stripeAccount]);
          const state = sessions[id] ?? "open";
          if (state !== "open") throw new Error(`session is ${state}`);
          sessions[id] = "expired";
          return { status: "expired" };
        },
        retrieve: async (id) => ({ status: sessions[id] ?? "open" }),
      },
    },
  };
  return { prisma, stripe, calls, marked, configured };
}

async function payLinkModule(w) {
  return loadModule("src/lib/pay-link.js", {
    "node:crypto": { randomBytes: () => Buffer.alloc(12) },
    "@/lib/prisma": { prisma: w.prisma },
    "@/lib/stripe": { getBaseUrl: () => "https://quickpay.example", getStripe: () => w.stripe, isStripeConfigured: () => w.configured },
    "@/lib/product-codes": { releaseCode: async () => {} },
  }, { Buffer });
}

test("open checkouts of a product are expired on the seller's account and paid or finished ones are left alone", async () => {
  const links = [
    { id: "pl_open", sessionId: "cs_open", productId: "p1", sellerId: "seller_1", status: "PENDING", expiresAt: future() },
    { id: "pl_cancel", sessionId: "cs_cancel", productId: "p1", sellerId: "seller_1", status: "CANCELED", expiresAt: future() },
    { id: "pl_paid", sessionId: "cs_paid", productId: "p1", sellerId: "seller_1", status: "PENDING", expiresAt: future() },
    { id: "pl_done", sessionId: "cs_done", productId: "p1", sellerId: "seller_1", status: "COMPLETED", expiresAt: future() },
    { id: "pl_other", sessionId: "cs_other", productId: "p2", sellerId: "seller_1", status: "PENDING", expiresAt: future() },
  ];
  const w = payLinkWorld({ links, paid: ["pl_paid"] });
  const { expireProductCheckouts } = await payLinkModule(w);
  const result = await expireProductCheckouts("p1");
  assert.deepEqual({ ...result }, { expired: 2, open: 0 });
  assert.deepEqual(w.calls.map(([id]) => id).sort(), ["cs_cancel", "cs_open"]);
  assert.ok(w.calls.every(([, account]) => account === "acct_1"));
  assert.deepEqual(links.filter((l) => l.status === "EXPIRED").map((l) => l.id).sort(), ["pl_cancel", "pl_open"]);
});

test("a checkout Stripe already completed, or one with no known seller account, is reported as still open", async () => {
  const links = [
    { id: "pl_complete", sessionId: "cs_complete", productId: "p1", sellerId: "seller_1", status: "PENDING", expiresAt: future() },
    { id: "pl_orphan", sessionId: "cs_orphan", productId: "p1", sellerId: "seller_gone", status: "PENDING", expiresAt: future() },
  ];
  const w = payLinkWorld({ links, sessions: { cs_complete: "complete" } });
  const { expireProductCheckouts } = await payLinkModule(w);
  assert.deepEqual({ ...(await expireProductCheckouts("p1")) }, { expired: 0, open: 2 });
  assert.equal(links.filter((l) => l.status === "EXPIRED").length, 0);

  const offline = payLinkWorld({ links: [{ ...links[0], status: "PENDING" }], configured: false });
  const lib = await payLinkModule(offline);
  assert.deepEqual({ ...(await lib.expireProductCheckouts("p1")) }, { expired: 0, open: 1 });
  assert.equal(offline.calls.length, 0);
});

function productWorld({ open = 0, product: overrides = {} } = {}) {
  const product = {
    id: "p1", guildId: "g1", name: "VIP", description: null, price: { toString: () => "10" }, currency: "PLN", active: true,
    grantRoleId: null, roleDurationDays: null, deliveryMessage: "Thanks", useCodes: false, perUserLimit: null, createdAt: new Date(0),
    ...overrides,
  };
  const state = { product, deleted: false, expiries: 0, activeWrites: [] };
  const prisma = {
    guildProduct: {
      findUnique: async () => (state.deleted ? null : { ...state.product }),
      update: async ({ data }) => {
        Object.assign(state.product, data);
        return { ...state.product };
      },
      updateMany: async ({ data }) => {
        state.activeWrites.push(data.active);
        Object.assign(state.product, data);
        return { count: 1 };
      },
      delete: async () => {
        state.deleted = true;
        return {};
      },
    },
    guild: { findUnique: async () => ({ id: "g1", roles: [], botRolePosition: 10 }) },
    productCode: { count: async () => 0 },
    sale: { count: async () => 0 },
  };
  const payLink = {
    expireProductCheckouts: async (id) => {
      assert.equal(id, "p1");
      state.expiries += 1;
      state.activeAtExpiry = state.product.active;
      return { expired: open ? 0 : 1, open };
    },
  };
  return { state, prisma, payLink };
}

async function productRoute(w) {
  const input = await loadModule("src/lib/product-input.js", {
    "@/lib/currencies": await import("../src/lib/currencies.js"),
    "@/lib/roles": { roleProblem: () => null },
  }, { Number, Math, Object, Array, String });
  return loadModule("src/app/api/products/[id]/route.js", {
    "@/lib/session": { getSession: async () => ({ user: { id: "manager" } }) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: "manager" } }) }),
    "@/lib/prisma": { prisma: w.prisma },
    "@/lib/api": api,
    "@/lib/guilds": { assertGuildManager: async () => ({ id: "g1" }) },
    "@/lib/product-codes": { OUT_OF_CODES: "OUT_OF_CODES" },
    "@/lib/product-input": input,
    "@/lib/pay-link": w.payLink,
  }, { String, Object });
}

const params = { params: Promise.resolve({ id: "p1" }) };
const patch = (body) => new Request("https://quickpay.example", { method: "PATCH", body: JSON.stringify(body) });

test("repricing, pausing or changing what a product delivers expires its open checkouts, a rename does not", async () => {
  for (const [body, expires] of [
    [{ price: 12 }, true],
    [{ active: false }, true],
    [{ deliveryMessage: "Other" }, true],
    [{ currency: "EUR" }, true],
    [{ price: 10 }, false],
    [{ name: "VIP plus", description: "New text" }, false],
    [{ active: true }, false],
  ]) {
    const w = productWorld();
    const route = await productRoute(w);
    const res = await route.PATCH(patch(body), params);
    assert.equal(res.status, 200, JSON.stringify(body));
    assert.equal(w.state.expiries, expires ? 1 : 0, JSON.stringify(body));
  }
});

test("deleting a product pauses it, expires its checkouts and refuses while one cannot be closed", async () => {
  const blocked = productWorld({ open: 1 });
  const route = await productRoute(blocked);
  const res = await route.DELETE(new Request("https://quickpay.example", { method: "DELETE" }), params);
  assert.equal(res.status, 409);
  assert.match((await res.json()).message, /paying for this product/);
  assert.equal(blocked.state.deleted, false);
  assert.equal(blocked.state.activeAtExpiry, false);
  assert.equal(blocked.state.product.active, true);
  assert.deepEqual(blocked.state.activeWrites, [false, true]);

  const paused = productWorld({ open: 1, product: { active: false } });
  await (await productRoute(paused)).DELETE(new Request("https://quickpay.example", { method: "DELETE" }), params);
  assert.equal(paused.state.product.active, false);

  const clean = productWorld();
  const ok = await (await productRoute(clean)).DELETE(new Request("https://quickpay.example", { method: "DELETE" }), params);
  assert.equal(ok.status, 200);
  assert.equal(clean.state.deleted, true);
  assert.equal(clean.state.expiries, 1);
  assert.equal(clean.state.activeAtExpiry, false);
});
