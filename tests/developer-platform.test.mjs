import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";

import { loadModule, ownerWorkspace, storedSecretModule } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

// Webhook endpoints (fan-out, filters, plan pauses, secrets shown once) and the public API (keys, scopes, plan, rate
// limit headers, pagination, isolation between sellers). The Postgres twin is webhook-endpoints-pg.test.mjs.

const ENV = { NEXTAUTH_SECRET: "test-secret-for-the-data-box-0123456789", STORED_SECRETS_KEY: Buffer.alloc(32, 7).toString("base64") };
const globals = { process: { env: ENV }, Buffer, URL, setTimeout, clearTimeout, Math, JSON, Intl };

const dataBox = () => loadModule("src/lib/data-box.js", { "node:crypto": crypto }, globals);
const events = () => loadModule("src/lib/webhook-events.js", {}, globals);

// The in-memory double, with what the delivery code needs beyond it: createMany for attempt rows, the unique
// (websiteId, dedupeKey) index of webhook_deliveries, and upsert for usage counters.
function database(seed) {
  const db = memoryPrisma(seed, {
    sale: { website: ["website", "websiteId"], guild: ["guild", "guildId"] },
    webhookEndpoint: { website: ["website", "websiteId"] },
    apiKeyUsage: { key: ["apiKey", "keyId"] },
    checkoutButton: { website: ["website", "websiteId"] },
    guildProduct: { guild: ["guild", "guildId"] },
    roleSubscriptionProduct: { guild: ["guild", "guildId"] },
  });
  const { prisma, tables } = db;
  prisma.webhookDeliveryAttempt.createMany = async ({ data }) => {
    tables.webhookDeliveryAttempt ??= [];
    if (tables.webhookDeliveryAttempt.some((row) => row.deliveryId === data.deliveryId && row.number === data.number)) return { count: 0 };
    tables.webhookDeliveryAttempt.push({ ...data, createdAt: new Date() });
    return { count: 1 };
  };
  const create = prisma.webhookDelivery.create;
  prisma.webhookDelivery.create = async (args) => {
    const { websiteId, dedupeKey } = args.data;
    if (dedupeKey && (tables.webhookDelivery ?? []).some((row) => row.websiteId === websiteId && row.dedupeKey === dedupeKey)) {
      throw Object.assign(new Error("Unique constraint failed on the fields: (`websiteId`,`dedupeKey`)"), { code: "P2002" });
    }
    return create({ ...args, data: { attempts: 0, ...args.data } });
  };
  prisma.apiKeyUsage.upsert = async ({ where, create: data, update }) => {
    tables.apiKeyUsage ??= [];
    const { keyId, day } = where.keyId_day;
    const row = tables.apiKeyUsage.find((item) => item.keyId === keyId && item.day.getTime() === day.getTime());
    if (row) row.requests += update.requests.increment;
    else tables.apiKeyUsage.push({ ...data });
    return row ?? data;
  };
  prisma.webhookEndpoint.deleteMany = async ({ where }) => {
    const before = tables.webhookEndpoint.length;
    tables.webhookEndpoint = tables.webhookEndpoint.filter((row) => !(row.id === where.id && row.websiteId === where.websiteId));
    return { count: before - tables.webhookEndpoint.length };
  };
  return db;
}

async function deliveryLib(prisma, attempt) {
  const calls = [];
  const sender = {
    newEventId: () => `evt_${crypto.randomBytes(12).toString("hex")}`,
    webhookBody: ({ id, event, created = 1758000000, data }) => JSON.stringify({ id, event, created, data }),
    attemptWebhook: async (url, secret, options) => {
      calls.push({ url, secret, ...options });
      return attempt ? attempt({ url, secret, ...options }) : { ok: true, status: 200, host: new URL(url).host, durationMs: 4 };
    },
  };
  const endpoints = await loadModule("src/lib/webhook-endpoints.js", { "@/lib/stored-secret": await storedSecretModule(ENV) }, globals);
  const lib = await loadModule(
    "src/lib/webhook-deliveries.js",
    { "@/lib/prisma": { prisma }, "@/lib/deliver-webhook": sender, "@/lib/data-box": await dataBox(), "@/lib/webhook-endpoints": endpoints },
    globals
  );
  return { lib, calls, endpoints };
}

const SELLER = "user_seller";
const WEBSITE = "web_one";
const day = (offset) => new Date(Date.UTC(2026, 11, 1, 12) + offset * 60_000);

function seed({ plan = "NETWORK", endpoints = [] } = {}) {
  return {
    user: [{ id: SELLER, accountType: plan, grantedPlan: null, grantedPlanUntil: null, deletedAt: null, deletionRequestedAt: null }],
    website: [{ id: WEBSITE, ownerId: SELLER, domain: "https://shop.example.com", webhookUrl: "https://primary.example.com/hook", webhookSecret: "whsec_primary" }],
    webhookEndpoint: endpoints.map((endpoint, index) => ({
      websiteId: WEBSITE,
      sellerId: SELLER,
      enabled: true,
      events: [],
      consecutiveFailures: 0,
      createdAt: day(index),
      ...endpoint,
    })),
  };
}

test("the event catalogue lists today's events and the subscription events, and endpoint lists are checked", async () => {
  const lib = await events();
  for (const event of ["payment.completed", "payment.refunded", "payment.refund_failed", "payment.disputed", "payment.dispute_closed", "test"]) assert.ok(lib.WEBHOOK_EVENTS.includes(event), event);
  for (const event of ["created", "renewed", "payment_failed", "updated", "canceled", "ended"]) assert.ok(lib.WEBHOOK_EVENTS.includes(`subscription.${event}`), event);
  assert.deepEqual([...lib.endpointEvents(["payment.refunded", "payment.completed", "payment.refunded"]).value], ["payment.completed", "payment.refunded"]);
  assert.equal(lib.endpointEvents([...lib.SUBSCRIBABLE_EVENTS]).value.length, 0, "everything chosen means everything, later events too");
  assert.equal(lib.endpointEvents(["payment.complete"]).error, "Unknown webhook event");
  assert.equal(lib.endpointEvents("payment.completed").error, "Events must be a list");
  assert.equal(lib.subscribesTo([], "subscription.ended"), true);
  assert.equal(lib.subscribesTo(["payment.completed"], "payment.refunded"), false);
  assert.equal(lib.subscribesTo(["payment.completed"], "test"), true, "a test asked for an endpoint always reaches it");
});

test("one event fans out to the primary endpoint and every live endpoint subscribed to it, with its own secret", async () => {
  const { prisma, tables } = database(
    seed({
      endpoints: [
        { id: "whe_all", url: "https://all.example.com/hook", secret: "whsec_all" },
        { id: "whe_refunds", url: "https://refunds.example.com/hook", secret: "whsec_refunds", events: ["payment.refunded"] },
        { id: "whe_sales", url: "https://sales.example.com/hook", secret: "whsec_sales", events: ["payment.completed"] },
        { id: "whe_off", url: "https://off.example.com/hook", secret: "whsec_off", enabled: false },
      ],
    })
  );
  const { lib, calls } = await deliveryLib(prisma);
  const result = await lib.recordAndSend({ url: "https://primary.example.com/hook", secret: "whsec_primary", event: "payment.completed", data: { sale_id: "s1" }, websiteId: WEBSITE, sellerId: SELLER, dedupeKey: "payment.completed:s1", db: prisma });

  assert.equal(result.ok, true, "the answer is the primary endpoint's, as before");
  assert.deepEqual([...result.endpoints.map((item) => item.endpointId)].sort(), ["whe_all", "whe_sales"]);
  assert.deepEqual(calls.map((call) => `${call.url} ${call.secret}`).sort(), [
    "https://all.example.com/hook whsec_all",
    "https://primary.example.com/hook whsec_primary",
    "https://sales.example.com/hook whsec_sales",
  ]);
  const rows = tables.webhookDelivery;
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((row) => row.dedupeKey).sort(), ["payment.completed:s1", "payment.completed:s1@whe_all", "payment.completed:s1@whe_sales"]);
  assert.equal(rows.find((row) => row.dedupeKey === "payment.completed:s1").endpointId, undefined, "the primary delivery has no endpoint");
  assert.equal(new Set(rows.map((row) => row.eventId)).size, 3, "each delivery has its own event id");
  assert.equal(tables.webhookEndpoint.find((row) => row.id === "whe_all").lastSuccessAt instanceof Date, true, "endpoint health is recorded");

  // The refund reaches the endpoints that subscribe to it, and no others.
  calls.length = 0;
  await lib.recordAndSend({ url: "https://primary.example.com/hook", secret: "whsec_primary", event: "payment.refunded", data: { sale_id: "s1" }, websiteId: WEBSITE, sellerId: SELLER, dedupeKey: "payment.refunded:s1", db: prisma });
  assert.deepEqual(calls.map((call) => call.url).sort(), ["https://all.example.com/hook", "https://primary.example.com/hook", "https://refunds.example.com/hook"]);
});

test("a replayed event sends nothing again to any endpoint", async () => {
  const { prisma, tables } = database(seed({ endpoints: [{ id: "whe_a", url: "https://a.example.com/hook", secret: "whsec_a" }, { id: "whe_b", url: "https://b.example.com/hook", secret: "whsec_b" }] }));
  const { lib, calls } = await deliveryLib(prisma);
  const send = () => lib.recordAndSend({ url: "https://primary.example.com/hook", secret: "whsec_primary", event: "payment.completed", data: { sale_id: "s2" }, websiteId: WEBSITE, sellerId: SELLER, dedupeKey: "payment.completed:s2", db: prisma });
  await send();
  const again = await send();
  assert.equal(again.duplicate, true);
  assert.ok(again.endpoints.every((item) => item.duplicate), "every endpoint reports the duplicate");
  assert.equal(calls.length, 3);
  assert.equal(tables.webhookDelivery.length, 3);
});

test("a test event goes to the one endpoint it was asked for and never fans out", async () => {
  const { prisma } = database(seed({ endpoints: [{ id: "whe_a", url: "https://a.example.com/hook", secret: "whsec_a", events: ["payment.refunded"] }] }));
  const { lib, calls } = await deliveryLib(prisma);
  await lib.recordAndSend({ url: "https://primary.example.com/hook", secret: "whsec_primary", event: "test", data: {}, websiteId: WEBSITE, sellerId: SELLER, test: true, db: prisma });
  assert.deepEqual(calls.map((call) => call.url), ["https://primary.example.com/hook"]);
  await lib.recordAndSend({ url: "https://a.example.com/hook", secret: "whsec_a", event: "test", data: {}, websiteId: WEBSITE, sellerId: SELLER, test: true, endpointId: "whe_a", db: prisma });
  assert.deepEqual(calls.map((call) => call.url), ["https://primary.example.com/hook", "https://a.example.com/hook"]);
});

test("after a downgrade extra endpoints are kept but paused, their retries stop, and they resume after an upgrade", async () => {
  const { prisma, tables } = database(seed({ endpoints: [{ id: "whe_a", url: "https://a.example.com/hook", secret: "whsec_a" }] }));
  let up = false;
  const { lib, calls, endpoints } = await deliveryLib(prisma, () => (up ? { ok: true, status: 200, durationMs: 2 } : { ok: false, status: 503, durationMs: 2 }));
  const first = await lib.recordAndSend({ url: "https://primary.example.com/hook", secret: "whsec_primary", event: "payment.completed", data: { sale_id: "s3" }, websiteId: WEBSITE, sellerId: SELLER, dedupeKey: "payment.completed:s3", db: prisma });
  const queued = tables.webhookDelivery.find((row) => row.endpointId === "whe_a");
  assert.equal(queued.status, "retrying");
  assert.equal(first.endpoints[0].state, "retrying");

  tables.user[0].accountType = "PRO";
  calls.length = 0;
  await lib.recordAndSend({ url: "https://primary.example.com/hook", secret: "whsec_primary", event: "payment.completed", data: { sale_id: "s4" }, websiteId: WEBSITE, sellerId: SELLER, dedupeKey: "payment.completed:s4", db: prisma });
  assert.deepEqual(calls.map((call) => call.url), ["https://primary.example.com/hook"], "nothing goes to a paused endpoint");
  const retry = await lib.sendClaimed(prisma, { ...queued });
  assert.equal(retry.reason, "endpoint_paused");
  assert.equal(queued.status, "failed", "its waiting retry stops");
  assert.equal(calls.length, 1);
  assert.equal(tables.webhookEndpoint.length, 1, "the endpoint itself is kept");
  assert.equal(endpoints.endpointState(tables.webhookEndpoint[0], endpoints.liveEndpointIds(tables.webhookEndpoint, tables.user[0])), "paused");

  tables.user[0].accountType = "NETWORK";
  up = true;
  calls.length = 0;
  await lib.recordAndSend({ url: "https://primary.example.com/hook", secret: "whsec_primary", event: "payment.completed", data: { sale_id: "s5" }, websiteId: WEBSITE, sellerId: SELLER, dedupeKey: "payment.completed:s5", db: prisma });
  assert.deepEqual(calls.map((call) => call.url).sort(), ["https://a.example.com/hook", "https://primary.example.com/hook"], "it resumes after the upgrade");
});

test("a removed or switched off endpoint stops its retries, and retries use the endpoint's current address and secret", async () => {
  const { prisma, tables } = database(seed({ endpoints: [{ id: "whe_a", url: "https://a.example.com/hook", secret: "whsec_a" }] }));
  const { lib, calls } = await deliveryLib(prisma, (call) => (call.attempt === 1 ? { ok: false, reason: "timeout" } : { ok: true, status: 204 }));
  await lib.recordAndSend({ url: "https://primary.example.com/hook", secret: "whsec_primary", event: "payment.completed", data: { sale_id: "s6" }, websiteId: WEBSITE, sellerId: SELLER, dedupeKey: "payment.completed:s6", db: prisma });
  const queued = tables.webhookDelivery.find((row) => row.endpointId === "whe_a");
  tables.webhookEndpoint[0].url = "https://moved.example.com/hook";
  tables.webhookEndpoint[0].secret = "whsec_new";
  calls.length = 0;
  const sent = await lib.sendClaimed(prisma, { ...queued, sellerId: SELLER });
  assert.equal(sent.ok, true);
  assert.deepEqual([calls[0].url, calls[0].secret], ["https://moved.example.com/hook", "whsec_new"]);

  queued.status = "retrying";
  tables.webhookEndpoint[0].enabled = false;
  assert.equal((await lib.sendClaimed(prisma, { ...queued })).reason, "endpoint_disabled");
  tables.webhookEndpoint.length = 0;
  queued.status = "retrying";
  assert.equal((await lib.sendClaimed(prisma, { ...queued })).reason, "endpoint_removed");
  assert.equal(calls.length, 1, "nothing is sent to an endpoint that is off or gone");
});

test("a delivered event can be replayed with the same id and stays delivered when the replay fails", async () => {
  const { prisma, tables } = database(seed());
  let fail = false;
  const { lib, calls } = await deliveryLib(prisma, () => (fail ? { ok: false, status: 500, durationMs: 1 } : { ok: true, status: 200, durationMs: 1 }));
  const first = await lib.recordAndSend({ url: "https://primary.example.com/hook", secret: "whsec_primary", event: "payment.completed", data: { sale_id: "s7" }, websiteId: WEBSITE, sellerId: SELLER, dedupeKey: "payment.completed:s7", db: prisma });
  const row = tables.webhookDelivery[0];
  assert.equal(row.status, "delivered");
  assert.equal(lib.canRetry(row), false);
  assert.equal(lib.canReplay(row), true);

  fail = true;
  const { result } = await lib.replayNow(prisma, { deliveryId: first.deliveryId, sellerId: SELLER });
  assert.equal(result.ok, false);
  assert.equal(row.status, "delivered", "a failed replay does not undo the delivery");
  assert.equal(row.nextAttemptAt, null, "and schedules no automatic retries");
  assert.equal(calls[1].eventId, calls[0].eventId, "same event id");
  assert.equal(calls[1].body, calls[0].body, "same body");
  assert.equal(calls[1].attempt, 2);
  assert.deepEqual({ ...(await lib.replayNow(prisma, { deliveryId: first.deliveryId, sellerId: "user_other" })) }, { error: "not_found" });
  row.payload = null;
  assert.deepEqual({ ...(await lib.replayNow(prisma, { deliveryId: first.deliveryId, sellerId: SELLER })) }, { error: "body_cleared" });
});

async function adminLib(prisma) {
  const stored = await storedSecretModule(ENV);
  const endpoints = await loadModule("src/lib/webhook-endpoints.js", { "@/lib/stored-secret": stored }, globals);
  const deliver = { webhookTarget: (value) => { try { const url = new URL(value); return url.protocol === "https:" ? url : null; } catch { return null; } } };
  const sent = [];
  return {
    sent,
    stored,
    lib: await loadModule(
      "src/lib/webhook-endpoint-admin.js",
      {
        "@/lib/deliver-webhook": deliver,
        "@/lib/plan-usage": await loadModule("src/lib/plan-usage.js", {}, globals),
        "@/lib/stored-secret": stored,
        "@/lib/webhook-deliveries": { recordAndSend: async (args) => (sent.push(args), { ok: true, status: 200, deliveryId: "whd_test" }) },
        "@/lib/webhook-endpoints": endpoints,
      },
      globals
    ),
  };
}

test("an endpoint's secret is given out once, stored sealed, and never part of a list", async () => {
  const { prisma, tables } = database(seed());
  const { lib, stored } = await adminLib(prisma);
  const input = lib.endpointInput({ url: "https://new.example.com/hook", description: "ERP", events: ["payment.completed"] });
  const created = await lib.createEndpoint(prisma, { websiteId: WEBSITE, sellerId: SELLER, input: input.data });
  assert.match(created.secret, /^whsec_[0-9a-f]{48}$/);
  assert.equal("secret" in created.endpoint, false);
  const row = tables.webhookEndpoint[0];
  assert.match(row.secret, /^sec1:/, "stored sealed");
  assert.ok(!row.secret.includes(created.secret));
  assert.equal(stored.webhookEndpointSecret(row), created.secret);
  const listed = await lib.listEndpoints(prisma, { websiteId: WEBSITE, seller: tables.user[0] });
  assert.equal(listed.length, 1);
  assert.ok(!JSON.stringify(listed).includes("whsec_"), "a list never carries a secret");
  assert.equal(listed[0].state, "active");

  const rotated = await lib.rotateEndpointSecret(prisma, { websiteId: WEBSITE, endpointId: row.id });
  assert.notEqual(rotated.secret, created.secret);
  assert.equal(stored.webhookEndpointSecret(row), rotated.secret);
});

test("extra endpoints need Network, stop at the plan's count, and a paused one cannot be switched on", async () => {
  const { prisma, tables } = database(seed({ plan: "PRO" }));
  const { lib } = await adminLib(prisma);
  const input = (n) => lib.endpointInput({ url: `https://e${n}.example.com/hook` }).data;
  const refused = await lib.createEndpoint(prisma, { websiteId: WEBSITE, sellerId: SELLER, input: input(0) });
  assert.equal(refused.refused.code, "plan_feature");
  assert.match(refused.refused.message, /Network/);

  tables.user[0].accountType = "NETWORK";
  for (let n = 0; n < 4; n++) assert.ok((await lib.createEndpoint(prisma, { websiteId: WEBSITE, sellerId: SELLER, input: input(n) })).secret);
  const full = await lib.createEndpoint(prisma, { websiteId: WEBSITE, sellerId: SELLER, input: input(5) });
  assert.equal(full.refused.code, "plan_limit");
  assert.equal(tables.webhookEndpoint.length, 4, "the primary and 4 more make Network's 5");

  const id = tables.webhookEndpoint[0].id;
  await lib.updateEndpoint(prisma, { websiteId: WEBSITE, sellerId: SELLER, endpointId: id, input: { enabled: false } });
  tables.user[0].accountType = "BASIC";
  const blocked = await lib.updateEndpoint(prisma, { websiteId: WEBSITE, sellerId: SELLER, endpointId: id, input: { enabled: true } });
  assert.equal(blocked.refused.code, "plan_feature");
  const edited = await lib.updateEndpoint(prisma, { websiteId: WEBSITE, sellerId: SELLER, endpointId: id, input: { description: "kept for later" } });
  assert.equal(edited.endpoint.description, "kept for later", "a paused endpoint can still be edited");
  assert.equal(tables.webhookEndpoint.length, 4, "nothing is deleted on a downgrade");
});

test("endpoint addresses follow the primary endpoint's rules", async () => {
  const { prisma } = database(seed());
  const { lib } = await adminLib(prisma);
  assert.equal(lib.endpointInput({ url: "http://example.com/hook" }).error, "Enter a valid https webhook URL");
  assert.equal(lib.endpointInput({ url: "" }).error, "Enter a valid https webhook URL");
  assert.equal(lib.endpointInput({ url: "https://ok.example.com", events: ["nope"] }).error, "Unknown webhook event");
  assert.match(lib.endpointInput({ url: "https://ok.example.com", description: "x".repeat(121) }).error, /at most 120/);
  assert.deepEqual(lib.endpointInput({ enabled: "yes" }, { partial: true }).error, "Enabled must be true or false");
});

test("the endpoints route lists endpoints without secrets", async () => {
  const { prisma } = database(seed({ endpoints: [{ id: "whe_a", url: "https://a.example.com/hook", secret: "whsec_supersecret" }] }));
  const { lib } = await adminLib(prisma);
  const endpoints = await loadModule("src/lib/webhook-endpoints.js", { "@/lib/stored-secret": await storedSecretModule(ENV) }, globals);
  const route = await loadModule(
    "src/app/api/websites/[id]/endpoints/route.js",
    {
      "@/lib/prisma": { prisma },
      "@/lib/api": { ok: (data, init) => Response.json({ error: false, ...data }, init), fail: (message, status = 400) => Response.json({ error: true, message }, { status }) },
      "@/lib/workspace": ownerWorkspace(SELLER),
      "@/lib/plan-features": await loadModule("src/lib/plan-features.js", {}, globals),
      "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }), tooManyRequests: () => Response.json({}, { status: 429 }) },
      "@/lib/webhook-endpoint-admin": lib,
      "@/lib/webhook-endpoints": endpoints,
    },
    globals
  );
  const res = await route.GET(new Request("https://x/api"), { params: Promise.resolve({ id: WEBSITE }) });
  const text = await res.text();
  assert.equal(res.status, 200);
  assert.ok(!text.includes("whsec_supersecret") && !text.includes("\"secret\""), text);
  assert.equal(JSON.parse(text).endpoints[0].url, "https://a.example.com/hook");
});

test("endpoint health sums attempts per endpoint", async () => {
  const { prisma } = database(seed());
  const { lib } = await adminLib(prisma);
  const health = lib.healthOf(
    [{ endpointId: null, attempts: 4, succeeded: 3, avgMs: 120.4 }, { endpointId: "whe_a", attempts: 2, succeeded: 0, avgMs: null }],
    [{ endpointId: "whe_a", error: "timeout", createdAt: day(0) }]
  );
  assert.deepEqual({ ...health.get("primary") }, { attempts: 4, succeeded: 3, successRate: 75, averageMs: 120, lastError: null, lastErrorAt: null });
  assert.equal(health.get("whe_a").successRate, 0);
  assert.equal(health.get("whe_a").lastError, "timeout");
});

// API keys

async function keysLib(cryptoImpl = crypto) {
  return loadModule("src/lib/api-keys.js", { "node:crypto": cryptoImpl }, globals);
}

test("API keys are random, stored as SHA-256 hashes only, and compared in constant time", async () => {
  let constantTime = 0;
  const lib = await keysLib({ ...crypto, timingSafeEqual: (a, b) => ((constantTime += 1), crypto.timingSafeEqual(a, b)) });
  const made = lib.newApiKey();
  assert.match(made.key, /^qpk_live_[0-9a-f]{48}$/);
  assert.equal(made.prefix, made.key.slice(0, 13));
  assert.match(made.prefix, /^qpk_live_[0-9a-f]{4}$/);
  assert.equal(made.keyHash, crypto.createHash("sha256").update(made.key).digest("hex"));
  assert.ok(!made.keyHash.includes(made.key.slice(9)));
  assert.notEqual(lib.newApiKey().key, made.key);
  assert.equal(lib.keyMatches(made.key, made.keyHash), true);
  assert.equal(lib.keyMatches(`${made.key.slice(0, -1)}0`, made.keyHash), made.key.endsWith("0"));
  assert.equal(lib.keyMatches(made.key, "short"), false);
  assert.equal(constantTime, 2, "every comparison of a full hash goes through timingSafeEqual");
  assert.equal(lib.bearerKey(`Bearer ${made.key}`), made.key);
  assert.equal(lib.bearerKey(made.key), null);
  assert.equal(lib.looksLikeApiKey("qpk_live_abc"), false);
  assert.deepEqual([...lib.apiScopes(["usage:read", "sales:read", "sales:read"]).value], ["sales:read", "usage:read"]);
  assert.equal(lib.apiScopes(["sales:write"]).error, "Unknown API scope");
  assert.equal(lib.apiScopes([]).error, "Choose at least one scope");
});

async function keyAdmin() {
  return loadModule(
    "src/lib/api-key-admin.js",
    { "@/lib/plan-features": await loadModule("src/lib/plan-features.js", {}, globals), "@/lib/plan-usage": await loadModule("src/lib/plan-usage.js", {}, globals), "@/lib/api-keys": await keysLib() },
    globals
  );
}

test("API keys need Network, stop at 10, rotate with an overlap, and are kept on a downgrade", async () => {
  const { prisma, tables } = database({ user: [{ id: SELLER, accountType: "PRO", deletedAt: null, deletionRequestedAt: null }] });
  const lib = await keyAdmin();
  const refused = await lib.createApiKey(prisma, { sellerId: SELLER, createdById: SELLER, name: "ERP", scopes: ["sales:read"] });
  assert.equal(refused.refused.code, "plan_feature");

  tables.user[0].accountType = "NETWORK";
  const now = new Date("2026-12-20T10:00:00Z");
  const made = [];
  for (let n = 0; n < 10; n++) made.push(await lib.createApiKey(prisma, { sellerId: SELLER, createdById: SELLER, name: `k${n}`, scopes: ["sales:read"], now }));
  assert.ok(made.every((item) => item.secret && !("keyHash" in item.key)), "the answer has the key once and never its hash");
  assert.ok(tables.apiKey.every((row) => !Object.values(row).includes(made[0].secret)), "the key itself is not stored");
  assert.equal((await lib.createApiKey(prisma, { sellerId: SELLER, createdById: SELLER, name: "k10", scopes: ["sales:read"], now })).refused.code, "plan_limit");

  // Rotating works with every place taken, and the old key keeps 24 hours.
  const rotated = await lib.rotateApiKey(prisma, { sellerId: SELLER, createdById: SELLER, keyId: made[0].key.id, now });
  assert.ok(rotated.secret);
  assert.equal(rotated.previous.expiresAt.getTime(), now.getTime() + 24 * 3_600_000);
  const later = new Date(now.getTime() + 25 * 3_600_000);
  const listed = await lib.listApiKeys(prisma, { sellerId: SELLER, now: later });
  assert.equal(listed.find((key) => key.id === made[0].key.id).state, "revoked", "the overlap ended");
  assert.equal(tables.apiKey.filter((row) => !row.revokedAt).length, 10, "plan usage counts what still works");

  tables.user[0].accountType = "BASIC";
  assert.equal((await lib.listApiKeys(prisma, { sellerId: SELLER, now: later })).length, 11, "nothing is deleted on a downgrade");
  assert.deepEqual({ ...(await lib.revokeApiKey(prisma, { sellerId: "user_other", keyId: made[1].key.id })) }, { missing: true });
});

// The public API

const KEY_TEXT = `qpk_live_${"ab".repeat(24)}`;

async function apiSetup({ plan = "NETWORK", scopes = ["sales:read", "products:read", "subscriptions:read", "usage:read"], limiter } = {}) {
  const keys = await keysLib();
  const db = database({
    user: [
      { id: SELLER, accountType: plan, deletedAt: null, deletionRequestedAt: null },
      { id: "user_other", accountType: "NETWORK", deletedAt: null, deletionRequestedAt: null },
    ],
    apiKey: [{ id: "apk_one", sellerId: SELLER, keyHash: keys.hashApiKey(KEY_TEXT), scopes, expiresAt: null, revokedAt: null, lastUsedAt: null, createdAt: day(0) }],
    website: [
      { id: WEBSITE, ownerId: SELLER, domain: "https://shop.example.com" },
      { id: "web_other", ownerId: "user_other", domain: "https://other.example.com" },
    ],
    sale: [
      ...Array.from({ length: 5 }, (_, n) => ({ id: `sale_${n}`, sellerId: SELLER, source: "WEBSITE", websiteId: WEBSITE, itemName: `Item ${n}`, amount: 10 + n, currency: "USD", customerEmail: "buyer@example.com", discordUserId: "123456789012345678", deliveryCode: "SECRET-CODE", createdAt: day(n), refundedAt: n === 4 ? day(10) : null })),
      { id: "sale_other", sellerId: "user_other", source: "WEBSITE", websiteId: "web_other", itemName: "Not yours", amount: 1, currency: "USD", createdAt: day(2) },
    ],
  });
  const counts = new Map();
  const rateLimit =
    limiter ??
    (async (key, { limit }) => {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      const resetAt = new Date(Date.UTC(2026, 11, 20, 10, 1));
      return count > limit ? { ok: false, count, remaining: 0, resetAt, retryAfter: 42 } : { ok: true, count, remaining: limit - count, resetAt, retryAfter: 0 };
    });
  const v1 = await loadModule(
    "src/lib/api-v1.js",
    { "@/lib/prisma": { prisma: db.prisma }, "@/lib/plan-features": await loadModule("src/lib/plan-features.js", {}, globals), "@/lib/rate-limit": { rateLimit, clientIp: () => "203.0.113.9" }, "@/lib/api-keys": keys },
    globals
  );
  const data = await loadModule(
    "src/lib/api-v1-data.js",
    {
      "@/components/dash/sales/status": { deliveryStatus: (sale) => (sale.source === "GUILD" ? "delivered" : null) },
      "@/lib/currencies": await loadModule("src/lib/currencies.js", {}, globals),
      "@/lib/sales-csv": { SALE_EXPORT_SELECT: { createdAt: true, source: true, itemName: true, amount: true, currency: true, customerEmail: true, refundedAt: true, disputeId: true, disputeOutcome: true, discountCode: true, discountAmount: true, grantRoleId: true, roleExpiresAt: true, roleRemovedAt: true, website: { select: { domain: true } }, guild: { select: { name: true } } } },
      "@/lib/plan-usage": { planUsage: async () => ({ plan: { id: "NETWORK", key: "network", name: "Network" }, resources: [], extras: { apiKeys: { used: 1, limit: 10 }, webhookEndpoints: 5 } }) },
      "@/lib/product-pages": { siteUrl: () => "https://quickpay.example" },
      "@/lib/api-keys": keys,
      "@/lib/api-key-admin": { keyUsage: async () => ({ days: [{ date: "2026-12-20", requests: 3 }], perKey: {} }) },
    },
    globals
  );
  const route = (path) =>
    loadModule(path, { "@/lib/prisma": { prisma: db.prisma }, "@/lib/api-v1": v1, "@/lib/api-v1-data": data }, globals);
  return { db, v1, data, route, counts };
}

const call = (handler, url, { key = KEY_TEXT, params } = {}) =>
  handler(new Request(`https://quickpay.example${url}`, { headers: key ? { authorization: `Bearer ${key}` } : {} }), params ? { params: Promise.resolve(params) } : undefined);

test("requests without a valid key are refused before anything is read", async () => {
  const { route } = await apiSetup();
  const { GET } = await route("src/app/api/v1/sales/route.js");
  const missing = await call(GET, "/api/v1/sales", { key: null });
  assert.equal(missing.status, 401);
  assert.equal((await missing.json()).error.code, "missing_api_key");
  assert.equal((await call(GET, "/api/v1/sales", { key: `qpk_live_${"cd".repeat(24)}` })).status, 401);
  assert.equal((await call(GET, "/api/v1/sales", { key: "not-a-key" })).status, 401);
});

test("scopes are enforced per endpoint", async () => {
  const { route } = await apiSetup({ scopes: ["products:read"] });
  const sales = await call((await route("src/app/api/v1/sales/route.js")).GET, "/api/v1/sales");
  assert.equal(sales.status, 403);
  const body = await sales.json();
  assert.equal(body.error.code, "insufficient_scope");
  assert.equal(body.error.required_scope, "sales:read");
  assert.equal((await call((await route("src/app/api/v1/products/route.js")).GET, "/api/v1/products")).status, 200);
});

test("keys stop working while the plan lacks API access and work again after an upgrade", async () => {
  const { route, db } = await apiSetup({ plan: "PRO" });
  const { GET } = await route("src/app/api/v1/sales/route.js");
  const refused = await call(GET, "/api/v1/sales");
  assert.equal(refused.status, 403);
  const body = await refused.json();
  assert.equal(body.error.code, "plan_required");
  assert.match(body.error.message, /Network/);
  assert.equal(db.tables.apiKey.length, 1, "the key is kept");
  db.tables.user[0].accountType = "NETWORK";
  assert.equal((await call(GET, "/api/v1/sales")).status, 200);
  db.tables.apiKey[0].revokedAt = new Date();
  assert.equal((await (await call(GET, "/api/v1/sales")).json()).error.code, "api_key_revoked");
});

test("every answer carries rate limit headers, and the limit answers 429 with Retry-After", async () => {
  const { route, db } = await apiSetup();
  const { GET } = await route("src/app/api/v1/usage/route.js");
  const res = await call(GET, "/api/v1/usage");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-ratelimit-limit"), "120");
  assert.equal(res.headers.get("x-ratelimit-remaining"), "119");
  assert.equal(res.headers.get("x-ratelimit-reset"), String(Date.UTC(2026, 11, 20, 10, 1) / 1000));
  const usage = await res.json();
  assert.equal(usage.api.rate_limit.requests, 120);
  assert.equal(db.tables.apiKeyUsage[0].requests, 1, "the request is counted for the key and day");
  assert.ok(db.tables.apiKey[0].lastUsedAt instanceof Date);

  const limited = await apiSetup({ limiter: async () => ({ ok: false, remaining: 0, resetAt: new Date(Date.UTC(2026, 11, 20, 10, 1)), retryAfter: 42 }) });
  const blocked = await call((await limited.route("src/app/api/v1/sales/route.js")).GET, "/api/v1/sales");
  // The key is valid, so the 429 comes from the key's own limit.
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("retry-after"), "42");
  assert.equal(blocked.headers.get("x-ratelimit-remaining"), "0");
});

test("sales are paginated with a cursor, newest first, with no item twice", async () => {
  const { route } = await apiSetup();
  const { GET } = await route("src/app/api/v1/sales/route.js");
  const seen = [];
  let cursor = null;
  for (let page = 0; page < 5; page++) {
    const res = await call(GET, `/api/v1/sales?limit=2${cursor ? `&starting_after=${cursor}` : ""}`);
    const body = await res.json();
    assert.equal(res.status, 200, JSON.stringify(body));
    seen.push(...body.data.map((sale) => sale.id));
    cursor = body.next_cursor;
    if (!body.has_more) break;
  }
  assert.deepEqual(seen, ["sale_4", "sale_3", "sale_2", "sale_1", "sale_0"]);
  assert.equal((await call(GET, "/api/v1/sales?limit=500")).status, 400);
  assert.equal((await call(GET, "/api/v1/sales?starting_after=@@")).status, 400);
  const refunded = await (await call(GET, "/api/v1/sales?status=refunded")).json();
  assert.deepEqual(refunded.data.map((sale) => sale.id), ["sale_4"]);
  assert.equal(refunded.data[0].status, "refunded");
});

test("a key reads only its own seller's data and never buyers' Discord ids or delivery codes", async () => {
  const { route } = await apiSetup();
  const list = await (await call((await route("src/app/api/v1/sales/route.js")).GET, "/api/v1/sales?limit=100")).json();
  assert.ok(!list.data.some((sale) => sale.id === "sale_other"));
  const text = JSON.stringify(list);
  assert.ok(!text.includes("123456789012345678") && !text.includes("SECRET-CODE"), text);
  const one = (await route("src/app/api/v1/sales/[id]/route.js")).GET;
  assert.equal((await call(one, "/api/v1/sales/sale_other", { params: { id: "sale_other" } })).status, 404, "another seller's sale looks missing");
  const mine = await call(one, "/api/v1/sales/sale_1", { params: { id: "sale_1" } });
  assert.equal((await mine.json()).data.amount, 11);
  const filtered = await (await call((await route("src/app/api/v1/sales/route.js")).GET, "/api/v1/sales?website=web_other")).json();
  assert.deepEqual(filtered.data, [], "filtering by another seller's website finds nothing");
});

test("pagination cursors round trip and pages merge several lists in order", async () => {
  const pages = await loadModule("src/lib/api-pagination.js", {}, globals);
  const cursor = pages.encodeCursor({ createdAt: day(3), id: "sale_3" });
  const back = pages.decodeCursor(cursor).value;
  assert.equal(back.createdAt.getTime(), day(3).getTime());
  assert.equal(back.id, "sale_3");
  assert.ok(pages.decodeCursor("e30").error, "a cursor needs its fields");
  const merged = pages.pageOf([{ id: "a", createdAt: day(1) }, { id: "b", createdAt: day(3) }, { id: "c", createdAt: day(2) }], 2);
  assert.deepEqual([...merged.data.map((row) => row.id)], ["b", "c"]);
  assert.equal(merged.hasMore, true);
  assert.equal(pages.decodeCursor(merged.nextCursor).value.id, "c");
  assert.equal(pages.timeParam("1798027200", "x").value.toISOString(), "2026-12-23T12:00:00.000Z");
  assert.ok(pages.timeParam("yesterday", "created_gte").error);
});
