import assert from "node:assert/strict";
import crypto, { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";

import pg from "pg";

import { loadModule, storedSecretModule, workspaceFromSession } from "./helpers.mjs";
import { acceptedLegalModule } from "./legal-helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

const api = {
  ok: (data, init) => Response.json({ error: false, ...data }, init),
  fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
};
const globals = { URL, Math, Symbol, process: { env: {} } };
const { returnAddress } = await import("../src/lib/origin.js");
const origin = { normaliseOrigin: (value) => (typeof value === "string" && value.startsWith("https://") ? new URL(value).origin : null), returnAddress };

function world(users) {
  const state = { users: new Map(users.map((u) => [u.id, { deletedAt: null, deletionRequestedAt: null, stripeAccountId: null, ...u }])), websites: [], buttons: [], stripe: [] };
  const matches = (row, where) =>
    Object.entries(where).every(([key, value]) => (key === "id" ? row.id === value : (row[key] ?? null) === value));
  const prisma = {
    user: {
      findUnique: async ({ where }) => (state.users.has(where.id) ? { ...state.users.get(where.id) } : null),
      updateMany: async ({ where, data }) => {
        const row = state.users.get(where.id);
        if (!row || !matches(row, where)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
    website: {
      findUnique: async ({ where }) =>
        state.websites.find((w) => (where.id ? w.id === where.id : w.domain === where.domain)) ?? null,
      count: async ({ where }) => state.websites.filter((w) => w.ownerId === where.ownerId).length,
      updateMany: async ({ where, data }) => {
        const row = state.websites.find((w) => w.id === where.id && w.ownerId === where.ownerId);
        if (!row) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
      findFirst: async ({ where }) => state.websites.find((w) => w.id === where.id && w.ownerId === where.ownerId) ?? null,
      update: async ({ where, data }) => {
        const row = state.websites.find((w) => w.id === where.id);
        Object.assign(row, data);
        return { id: row.id };
      },
      create: async ({ data }) => {
        const row = { id: `web_${state.websites.length + 1}`, ...data };
        state.websites.push(row);
        return { id: row.id, domain: row.domain };
      },
    },
    guildProduct: { count: async () => 0 },
    roleSubscriptionProduct: { count: async () => 0 },
    checkoutButton: {
      count: async () => state.buttons.length,
      create: async ({ data }) => {
        const row = { id: `btn_${state.buttons.length + 1}`, ...data };
        state.buttons.push(row);
        return { id: row.id, name: row.name, price: row.price, currency: row.currency };
      },
    },
  };
  prisma.$transaction = async (run) => run(prisma);
  const stripeClient = {
    accounts: {
      create: async () => {
        const account = { id: `acct_new_${state.stripe.length + 1}` };
        state.stripe.push(["create", account.id]);
        return account;
      },
      update: async (id, params) => state.stripe.push(["update", id, params]),
    },
    accountLinks: { create: async ({ account }) => ({ url: `https://connect.stripe.test/${account}` }) },
    customers: { create: async () => ({ id: "cus_new" }) },
    subscriptions: { list: async () => ({ data: [] }) },
    checkout: {
      sessions: {
        list: async () => ({ data: [] }),
        create: async () => {
          state.stripe.push(["checkout"]);
          return { url: "https://checkout.stripe.test/pro" };
        },
      },
    },
  };
  const stripe = { getStripe: () => stripeClient, isStripeConfigured: () => true, getBaseUrl: () => "https://quickpay.test" };
  return { state, prisma, stripe };
}

const session = (id) => ({ getSession: async () => ({ user: { id } }) });
const post = (body) => new Request("https://quickpay.test/api", { method: "POST", body: JSON.stringify(body) });

async function routes(w, userId) {
  const connectLib = await loadModule("src/lib/stripe-connect.js", { "@/lib/prisma": { prisma: w.prisma }, "@/lib/stripe": w.stripe }, globals);
  return {
    websites: await loadModule("src/app/api/websites/route.js", {
      "@/lib/legal": await acceptedLegalModule(),
      crypto: { default: crypto },
      "@/lib/session": session(userId),
      "@/lib/workspace": workspaceFromSession(session(userId)),
      "@/lib/prisma": { prisma: w.prisma },
      "@/lib/api": api,
      "@/lib/origin": origin,
    }, globals),
    buttons: await loadModule("src/app/api/websites/[id]/buttons/route.js", {
      "@/lib/session": session(userId),
      "@/lib/workspace": workspaceFromSession(session(userId)),
      "@/lib/prisma": { prisma: w.prisma },
      "@/lib/api": api,
      "@/lib/origin": origin,
      "@/lib/button-input": await loadModule("src/lib/button-input.js", {}, globals),
    }, globals),
    connect: await loadModule("src/app/api/stripe/connect/route.js", {
      "@/lib/legal": await acceptedLegalModule(),
      "@/lib/session": session(userId),
      "@/lib/workspace": workspaceFromSession(session(userId)),
      "@/lib/prisma": { prisma: w.prisma },
      "@/lib/api": api,
      "@/lib/stripe": w.stripe,
      "@/lib/stripe-connect": connectLib,
    }, globals),
    pro: await loadModule("src/app/api/subscription/checkout/route.js", {
      "@/lib/legal": await acceptedLegalModule(),
      "@/lib/session": session(userId),
      "@/lib/workspace": workspaceFromSession(session(userId)),
      "@/lib/prisma": { prisma: w.prisma },
      "@/lib/api": api,
      "@/lib/stripe": w.stripe,
      "@/lib/plan-billing": { ...(await loadModule("src/lib/plan-billing.js", {})), planPriceId: async () => "price_pro" },
      "@/lib/issuer": { ensureIssuerFooter: async () => false },
      "@/lib/origin": { returnUrlFor: (_path, base, fallback) => `${base}${fallback}` },
    }, globals),
    connectLib,
  };
}

test("a closed or closing account cannot add websites, buttons, Stripe onboarding or a Pro checkout", async () => {
  for (const flag of ["deletedAt", "deletionRequestedAt"]) {
    const w = world([{ id: "user_live" }, { id: "user_closed", [flag]: new Date() }]);
    w.state.websites.push({ id: "web_closed", ownerId: "user_closed", domain: "https://closed.example" });
    const r = await routes(w, "user_closed");

    const site = await r.websites.POST(post({ domain: "https://new.example" }));
    assert.equal(site.status, 409);
    const button = await r.buttons.POST(post({ name: "Key", price: 5 }), { params: Promise.resolve({ id: "web_closed" }) });
    assert.equal(button.status, 409);
    assert.equal((await r.connect.POST()).status, 409);
    assert.equal((await r.pro.POST(post({}))).status, 409);

    assert.deepEqual(w.state.websites.map((x) => x.id), ["web_closed"]);
    assert.equal(w.state.buttons.length, 0);
    assert.deepEqual(w.state.stripe, []);
  }
});

test("a live account still adds websites and buttons, and duplicate domains keep their answers", async () => {
  const w = world([{ id: "user_live" }, { id: "user_other" }]);
  const r = await routes(w, "user_live");
  const created = await r.websites.POST(post({ domain: "https://shop.example" }));
  assert.equal(created.status, 201);
  const { website } = await created.json();
  const row = w.state.websites.find((candidate) => candidate.id === website.id);
  assert.match(row.webhookSecret, /^sec1:/, "a new website's signing secret is stored sealed");
  assert.match((await storedSecretModule()).openSecret("websiteWebhookSecret", website.id, row.webhookSecret), /^whsec_[0-9a-f]{48}$/);
  assert.equal((await r.websites.POST(post({ domain: "https://shop.example" }))).status, 409);
  const other = await routes(w, "user_other");
  const taken = await other.websites.POST(post({ domain: "https://shop.example" }));
  assert.equal(taken.status, 409);
  assert.match((await taken.json()).message, /already registered/);

  const button = await r.buttons.POST(post({ name: "Key", price: 5 }), { params: Promise.resolve({ id: website.id }) });
  assert.equal(button.status, 201);
  const foreign = await other.buttons.POST(post({ name: "Key", price: 5 }), { params: Promise.resolve({ id: website.id }) });
  assert.equal(foreign.status, 404);
  assert.equal(w.state.buttons.length, 1);
});

test("a Stripe account created while the user is deleted is never stored on the tombstone and its owner tag is cleared", async () => {
  const w = world([{ id: "user_race" }]);
  const r = await routes(w, "user_race");
  const user = { ...w.state.users.get("user_race") };
  w.state.users.get("user_race").deletedAt = new Date();
  await assert.rejects(r.connectLib.getOrCreateAccount(user));
  assert.equal(w.state.users.get("user_race").stripeAccountId, null);
  assert.equal(JSON.stringify(w.state.stripe), JSON.stringify([["create", "acct_new_1"], ["update", "acct_new_1", { metadata: { quickpay_user: "" } }]]));

  const live = world([{ id: "user_ok" }]);
  const ok = await routes(live, "user_ok");
  const res = await ok.connect.POST();
  assert.equal(res.status, 200);
  assert.equal(live.state.users.get("user_ok").stripeAccountId, "acct_new_1");
});

async function hookModule(env) {
  return loadModule("src/lib/deliver-webhook.js", {
    crypto: await import("node:crypto"),
    "node:dns/promises": { lookup: async () => [{ address: "93.184.216.34" }] },
    "node:dns": { default: {} },
    "node:http": { default: { request: () => { throw new Error("http must not be used"); } } },
    "node:https": { default: { request: () => { throw new Error("no network in tests"); } } },
    "node:net": await import("node:net"),
  }, { process: { env }, URL, Buffer, setTimeout, clearTimeout });
}

async function websiteRoute(w, userId, env) {
  const hook = await hookModule(env);
  return loadModule("src/app/api/websites/[id]/route.js", {
    "@/lib/session": session(userId),
    "@/lib/workspace": workspaceFromSession(session(userId)),
    "@/lib/prisma": { prisma: w.prisma },
    "@/lib/api": api,
    "@/lib/origin": origin,
    "@/lib/deliver-webhook": hook,
    "@/lib/stripe": { getStripe: () => ({}), isStripeConfigured: () => false },
    "@/lib/website-checkouts": { expireWebsiteCheckouts: async () => ({ expired: 0, open: 0 }) },
  }, globals);
}

const patch = (body) => new Request("https://quickpay.test/api", { method: "PATCH", body: JSON.stringify(body) });

test("seller webhook URLs must be https when saved, with plain http only for localhost outside production", async () => {
  const w = world([{ id: "user_live" }]);
  w.state.websites.push({ id: "web_1", ownerId: "user_live", domain: "https://shop.example", webhookUrl: null });
  const params = { params: Promise.resolve({ id: "web_1" }) };
  const prod = await websiteRoute(w, "user_live", { NODE_ENV: "production" });
  for (const bad of ["http://hooks.example/qp", "HTTP://hooks.example/qp", "ftp://hooks.example", "http://localhost:3000/hook", "javascript:alert(1)"]) {
    const res = await prod.PATCH(patch({ webhookUrl: bad }), params);
    assert.equal(res.status, 400, bad);
    assert.equal(w.state.websites[0].webhookUrl, null, bad);
  }
  const good = await prod.PATCH(patch({ webhookUrl: " https://hooks.example/qp " }), params);
  assert.equal(good.status, 200);
  assert.equal(w.state.websites[0].webhookUrl, "https://hooks.example/qp");

  const dev = await websiteRoute(w, "user_live", { NODE_ENV: "development" });
  assert.equal((await dev.PATCH(patch({ webhookUrl: "http://localhost:3000/hook" }), params)).status, 200);
  assert.equal((await dev.PATCH(patch({ webhookUrl: "http://hooks.example/qp" }), params)).status, 400);
});

test("a closed account cannot rotate its website webhook secret, a live owner can", async () => {
  const load = (w, userId) => loadModule("src/app/api/websites/[id]/webhook/rotate/route.js", {
    crypto: { default: crypto },
    "@/lib/session": session(userId),
    "@/lib/workspace": workspaceFromSession(session(userId)),
    "@/lib/prisma": { prisma: w.prisma },
    "@/lib/api": api,
  }, globals);
  const params = { params: Promise.resolve({ id: "web_1" }) };
  const closed = world([{ id: "user_closed", deletedAt: new Date() }]);
  closed.state.websites.push({ id: "web_1", ownerId: "user_closed", domain: "deleted-web_1.invalid", webhookSecret: null });
  assert.equal((await (await load(closed, "user_closed")).POST(post({}), params)).status, 409);
  assert.equal(closed.state.websites[0].webhookSecret, null);

  const live = world([{ id: "user_live" }, { id: "user_other" }]);
  live.state.websites.push({ id: "web_1", ownerId: "user_live", domain: "https://shop.example", webhookSecret: "whsec_old" });
  assert.equal((await (await load(live, "user_other")).POST(post({}), params)).status, 404);
  assert.equal(live.state.websites[0].webhookSecret, "whsec_old");
  const res = await (await load(live, "user_live")).POST(post({}), params);
  assert.equal(res.status, 200);
  // The seller gets the new secret in plain text; the row keeps it sealed to this website.
  const { secret } = await res.json();
  const stored = live.state.websites[0].webhookSecret;
  assert.match(secret, /^whsec_[0-9a-f]{48}$/);
  assert.match(stored, /^sec1:/);
  assert.ok(!stored.includes(secret));
  const box = await storedSecretModule();
  assert.equal(box.openSecret("websiteWebhookSecret", "web_1", stored), secret);
});

test("a stored http webhook URL is never delivered to in production, and a closed account cannot edit its website", async () => {
  const prod = await hookModule({ NODE_ENV: "production" });
  assert.deepEqual({ ...(await prod.deliverWebhook("http://hooks.example/qp", "whsec_x", "test", {})) }, { ok: false, reason: "invalid_url" });
  assert.deepEqual({ ...(await prod.deliverWebhook("http://localhost/qp", "whsec_x", "test", {})) }, { ok: false, reason: "invalid_url" });
  assert.equal(prod.webhookTarget("https://hooks.example/qp")?.protocol, "https:");
  const dev = await hookModule({ NODE_ENV: "development" });
  assert.equal(dev.webhookTarget("http://127.0.0.1:4000/qp")?.hostname, "127.0.0.1");
  assert.equal(dev.webhookTarget("http://hooks.example/qp"), null);

  const w = world([{ id: "user_closed", deletionRequestedAt: new Date() }]);
  w.state.websites.push({ id: "web_1", ownerId: "user_closed", domain: "https://shop.example", webhookUrl: null });
  const route = await websiteRoute(w, "user_closed", { NODE_ENV: "production" });
  const res = await route.PATCH(patch({ webhookUrl: "https://hooks.example/qp" }), { params: Promise.resolve({ id: "web_1" }) });
  assert.equal(res.status, 409);
  assert.equal(w.state.websites[0].webhookUrl, null);
});

const url = process.env.QP_TEST_DATABASE_URL;
const skip = !url ? "set QP_TEST_DATABASE_URL to a local scratch database with every quickpay migration applied" : false;
const tag = randomBytes(5).toString("hex");
const U = { race: `user_t${tag}race`, gone: `user_t${tag}gone` };
let pool;
let prisma;

before(async () => {
  if (skip) return;
  assert.ok(isLocalDatabase(new URL(url)), "QP_TEST_DATABASE_URL must point at a local database");
  pool = new pg.Pool({ connectionString: url, max: 4 });
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 4 }) });
  for (const id of Object.values(U)) {
    await pool.query(`INSERT INTO quicksystems.users (id, email, "updatedAt") VALUES ($1, $2, now())`, [id, `${id}@example.test`]);
  }
});

after(async () => {
  if (skip) return;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`ALTER TABLE quicksystems.users DISABLE TRIGGER users_block_delete`);
    await client.query(`DELETE FROM quicksystems.websites WHERE "ownerId" = ANY($1)`, [Object.values(U)]);
    await client.query(`DELETE FROM quicksystems.account_deletions WHERE "userId" = ANY($1)`, [Object.values(U)]);
    await client.query(`DELETE FROM quicksystems.users WHERE id = ANY($1)`, [Object.values(U)]);
    await client.query(`ALTER TABLE quicksystems.users ENABLE TRIGGER users_block_delete`);
    await client.query("COMMIT");
  } finally {
    client.release();
    await prisma?.$disconnect();
    await pool?.end();
  }
});

async function websitesRoute(userId) {
  return loadModule("src/app/api/websites/route.js", {
    "@/lib/legal": await acceptedLegalModule(),
    crypto: { default: crypto },
    "@/lib/session": session(userId),
    "@/lib/workspace": workspaceFromSession(session(userId)),
    "@/lib/prisma": { prisma },
    "@/lib/api": api,
    "@/lib/origin": origin,
  }, globals);
}

test("a website create racing an account deletion waits for it and then refuses, so nothing outlives the scrub", { skip }, async () => {
  const route = await websitesRoute(U.race);
  const deleter = await pool.connect();
  try {
    await deleter.query("BEGIN");
    const [{ r }] = (await deleter.query(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [U.race])).rows;
    assert.equal(r.status, "ok");

    let settled = false;
    const pending = route.POST(post({ domain: `https://race-${tag}.example` })).then((res) => {
      settled = true;
      return res;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(settled, false, "the create waits for the deletion's lock on the user row");
    await deleter.query("COMMIT");

    const res = await pending;
    assert.equal(res.status, 409);
  } finally {
    deleter.release();
  }
  const rows = (await pool.query(`SELECT id FROM quicksystems.websites WHERE "ownerId" = $1`, [U.race])).rows;
  assert.equal(rows.length, 0);
});

test("a website created before the deletion is scrubbed by it, and a deleted account cannot add another", { skip }, async () => {
  const route = await websitesRoute(U.gone);
  const created = await route.POST(post({ domain: `https://gone-${tag}.example`, name: "Gone store" }));
  assert.equal(created.status, 201);
  assert.equal((await created.json()).website.name, "Gone store");
  const [{ r }] = (await pool.query(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [U.gone])).rows;
  assert.equal(r.status, "ok");
  const [site] = (await pool.query(`SELECT domain, name, "webhookSecret" FROM quicksystems.websites WHERE "ownerId" = $1`, [U.gone])).rows;
  assert.match(site.domain, /^deleted-.*\.invalid$/);
  assert.equal(site.name, null);
  assert.equal(site.webhookSecret, null);
  assert.equal((await route.POST(post({ domain: `https://again-${tag}.example` }))).status, 409);
});
