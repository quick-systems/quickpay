import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";

import { loadModule, storedSecretModule, TEST_SECRET_ENV } from "./helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

// Webhook fan-out against Postgres: the unique (websiteId, dedupeKey) index is what keeps a replayed Stripe event
// from sending anything twice, now once per endpoint, and an endpoint's removal takes its queued deliveries with it.
const url = process.env.QP_TEST_DATABASE_URL ?? process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QP_TEST_DATABASE_URL to a local scratch database" : false;
const globals = { process: { env: TEST_SECRET_ENV }, Buffer, URL, setTimeout, clearTimeout, Math, JSON };

async function setup() {
  assert.ok(isLocalDatabase(new URL(url)), "QP_TEST_DATABASE_URL must point at a local database");
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 6 }) });
  const tag = crypto.randomBytes(6).toString("hex");
  const sellerId = `user_e${tag}`;
  await prisma.user.create({ data: { id: sellerId, email: `${sellerId}@test.invalid`, name: "Seller", accountType: "NETWORK" } });
  const website = await prisma.website.create({
    data: { ownerId: sellerId, domain: `https://e${tag}.example.com`, webhookUrl: "https://primary.example.com/hook", webhookSecret: "whsec_primary" },
    select: { id: true },
  });
  const stored = await storedSecretModule();
  const endpoint = async (n, extra = {}) => {
    const id = `whe_${tag}${n}`.slice(0, 20);
    await prisma.webhookEndpoint.create({
      data: { id, websiteId: website.id, sellerId, url: `https://e${n}.example.com/hook`, secret: stored.sealSecret("webhookEndpointSecret", id, `whsec_${n}`), createdAt: new Date(Date.now() - (10 - n) * 1000), ...extra },
    });
    return id;
  };
  const calls = [];
  let answer = () => ({ ok: true, status: 200, durationMs: 3 });
  const sender = {
    newEventId: () => `evt_${crypto.randomBytes(12).toString("hex")}`,
    webhookBody: ({ id, event, created = 1758000000, data }) => JSON.stringify({ id, event, created, data }),
    attemptWebhook: async (target, secret, options) => {
      calls.push({ url: target, secret, ...options });
      // A little wait, so concurrent sends really overlap.
      await new Promise((resolve) => setTimeout(resolve, 5));
      return answer({ url: target, ...options });
    },
  };
  const endpoints = await loadModule("src/lib/webhook-endpoints.js", { "@/lib/stored-secret": stored }, globals);
  const dataBox = await loadModule("src/lib/data-box.js", { "node:crypto": crypto }, globals);
  const lib = await loadModule(
    "src/lib/webhook-deliveries.js",
    { "@/lib/prisma": { prisma }, "@/lib/deliver-webhook": sender, "@/lib/data-box": dataBox, "@/lib/webhook-endpoints": endpoints },
    globals
  );
  const cleanup = async () => {
    await prisma.webhookDelivery.deleteMany({ where: { sellerId } }).catch(() => {});
    await prisma.webhookEndpoint.deleteMany({ where: { sellerId } }).catch(() => {});
    await prisma.website.deleteMany({ where: { ownerId: sellerId } }).catch(() => {});
    await prisma.user.delete({ where: { id: sellerId } }).catch(() => {});
    await prisma.$disconnect();
  };
  return { prisma, lib, sellerId, websiteId: website.id, endpoint, calls, setAnswer: (fn) => (answer = fn), cleanup };
}

test("a replayed Stripe event with three endpoints delivers exactly once to each, however many workers race", { skip }, async () => {
  const ctx = await setup();
  try {
    const ids = [await ctx.endpoint(1), await ctx.endpoint(2, { events: ["payment.completed", "payment.refunded"] }), await ctx.endpoint(3)];
    // Subscribed elsewhere, so it never hears of this event.
    await ctx.endpoint(4, { events: ["payment.refunded"] });
    const send = () =>
      ctx.lib.recordAndSend({
        url: "https://primary.example.com/hook",
        secret: "whsec_primary",
        event: "payment.completed",
        data: { sale_id: "s1" },
        websiteId: ctx.websiteId,
        sellerId: ctx.sellerId,
        dedupeKey: "payment.completed:s1",
        db: ctx.prisma,
      });
    await Promise.all([send(), send(), send(), send()]);
    await send();

    const rows = await ctx.prisma.webhookDelivery.findMany({ where: { websiteId: ctx.websiteId }, orderBy: { endpointId: "asc" } });
    assert.equal(rows.length, 4, "the primary endpoint and the three subscribed endpoints, once each");
    assert.deepEqual(rows.map((row) => row.endpointId).filter(Boolean).sort(), [...ids].sort());
    assert.ok(rows.every((row) => row.status === "delivered"));
    assert.equal(new Set(rows.map((row) => row.eventId)).size, 4);
    const perUrl = new Map();
    for (const call of ctx.calls) perUrl.set(call.url, (perUrl.get(call.url) ?? 0) + 1);
    assert.deepEqual(Object.fromEntries(perUrl), {
      "https://primary.example.com/hook": 1,
      "https://e1.example.com/hook": 1,
      "https://e2.example.com/hook": 1,
      "https://e3.example.com/hook": 1,
    });
    // Each endpoint got its own secret, opened from its sealed column.
    assert.equal(ctx.calls.find((call) => call.url === "https://e2.example.com/hook").secret, "whsec_2");
    const health = await ctx.prisma.webhookEndpoint.findUnique({ where: { id: ids[0] } });
    assert.ok(health.lastSuccessAt);
    assert.equal(health.consecutiveFailures, 0);
  } finally {
    await ctx.cleanup();
  }
});

test("retries follow the endpoint's current address, stop when it is switched off, and removal takes its queue", { skip }, async () => {
  const ctx = await setup();
  try {
    const id = await ctx.endpoint(1);
    ctx.setAnswer(({ url: target }) => (target.includes("e1") ? { ok: false, status: 503, durationMs: 2 } : { ok: true, status: 200, durationMs: 2 }));
    await ctx.lib.recordAndSend({ url: "https://primary.example.com/hook", secret: "whsec_primary", event: "payment.completed", data: { sale_id: "s2" }, websiteId: ctx.websiteId, sellerId: ctx.sellerId, dedupeKey: "payment.completed:s2", db: ctx.prisma });
    let queued = await ctx.prisma.webhookDelivery.findFirst({ where: { endpointId: id } });
    assert.equal(queued.status, "retrying");
    assert.equal((await ctx.prisma.webhookEndpoint.findUnique({ where: { id } })).consecutiveFailures, 1);

    await ctx.prisma.webhookEndpoint.update({ where: { id }, data: { url: "https://moved.example.com/hook" } });
    ctx.setAnswer(() => ({ ok: false, status: 500, durationMs: 2 }));
    const later = new Date(Date.now() + 10 * 60_000);
    const [claimed] = (await ctx.lib.claimDue(ctx.prisma, { now: later })).filter((row) => row.id === queued.id);
    assert.equal(claimed.endpointId, id);
    await ctx.lib.sendClaimed(ctx.prisma, claimed);
    assert.equal(ctx.calls.at(-1).url, "https://moved.example.com/hook");
    assert.equal(ctx.calls.at(-1).eventId, queued.eventId, "the same event id on every attempt");

    await ctx.prisma.webhookEndpoint.update({ where: { id }, data: { enabled: false } });
    const evenLater = new Date(Date.now() + 2 * 86_400_000);
    const [again] = (await ctx.lib.claimDue(ctx.prisma, { now: evenLater })).filter((row) => row.id === queued.id);
    const sentBefore = ctx.calls.length;
    assert.equal((await ctx.lib.sendClaimed(ctx.prisma, again)).reason, "endpoint_disabled");
    assert.equal(ctx.calls.length, sentBefore);
    queued = await ctx.prisma.webhookDelivery.findUnique({ where: { id: queued.id } });
    assert.equal(queued.status, "failed");

    await ctx.prisma.webhookEndpoint.delete({ where: { id } });
    assert.equal(await ctx.prisma.webhookDelivery.count({ where: { endpointId: id } }), 0, "nothing queued for it can fall back to the primary endpoint");
    assert.equal(await ctx.prisma.webhookDelivery.count({ where: { websiteId: ctx.websiteId, endpointId: null } }), 1, "the primary delivery stays");
  } finally {
    await ctx.cleanup();
  }
});

test("a delivered event is replayed to its endpoint with the same id, and a double click sends it once", { skip }, async () => {
  const ctx = await setup();
  try {
    const id = await ctx.endpoint(1);
    await ctx.lib.recordAndSend({ url: "https://primary.example.com/hook", secret: "whsec_primary", event: "payment.completed", data: { sale_id: "s3" }, websiteId: ctx.websiteId, sellerId: ctx.sellerId, dedupeKey: "payment.completed:s3", db: ctx.prisma });
    const delivery = await ctx.prisma.webhookDelivery.findFirst({ where: { endpointId: id } });
    const before = ctx.calls.length;
    const results = await Promise.all([
      ctx.lib.replayNow(ctx.prisma, { deliveryId: delivery.id, sellerId: ctx.sellerId }),
      ctx.lib.replayNow(ctx.prisma, { deliveryId: delivery.id, sellerId: ctx.sellerId }),
    ]);
    assert.equal(results.filter((result) => result.error === "busy").length, 1);
    assert.equal(ctx.calls.length, before + 1);
    assert.equal(ctx.calls.at(-1).url, "https://e1.example.com/hook");
    assert.equal(ctx.calls.at(-1).eventId, delivery.eventId);
    const row = await ctx.prisma.webhookDelivery.findUnique({ where: { id: delivery.id }, include: { attemptsLog: { orderBy: { number: "asc" } } } });
    assert.equal(row.status, "delivered");
    assert.deepEqual(row.attemptsLog.map((attempt) => [attempt.number, attempt.manual]), [[1, false], [2, true]]);
  } finally {
    await ctx.cleanup();
  }
});

test("a deleted account loses its endpoints and API keys at once", { skip }, async () => {
  const ctx = await setup();
  try {
    await ctx.endpoint(1);
    await ctx.prisma.apiKey.create({ data: { sellerId: ctx.sellerId, name: "ERP", prefix: "qpk_live_abcd", keyHash: crypto.randomBytes(32).toString("hex"), scopes: ["sales:read"] } });
    await ctx.prisma.user.update({ where: { id: ctx.sellerId }, data: { deletedAt: new Date() } });
    assert.equal(await ctx.prisma.webhookEndpoint.count({ where: { sellerId: ctx.sellerId } }), 0);
    assert.equal(await ctx.prisma.apiKey.count({ where: { sellerId: ctx.sellerId } }), 0);
  } finally {
    await ctx.cleanup();
  }
});
