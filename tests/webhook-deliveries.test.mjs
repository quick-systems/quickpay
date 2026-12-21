import assert from "node:assert/strict";
import crypto, { randomBytes } from "node:crypto";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

const ENV = { NEXTAUTH_SECRET: "test-secret-for-the-data-box-0123456789" };
const globals = { process: { env: ENV }, Buffer, URL, setTimeout, clearTimeout, Math, JSON };

const dataBox = () => loadModule("src/lib/data-box.js", { "node:crypto": crypto }, globals);

async function deliveries({ prisma = {}, attempt } = {}) {
  const calls = [];
  const sender = {
    newEventId: () => `evt_${randomBytes(12).toString("hex")}`,
    webhookBody: ({ id, event, created = 1758000000, data }) => JSON.stringify({ id, event, created, data }),
    attemptWebhook: async (url, secret, options) => {
      calls.push({ url, secret, ...options });
      return attempt ? attempt(calls.length, { url, secret, ...options }) : { ok: true, status: 200, host: "example.com", durationMs: 3 };
    },
  };
  const lib = await loadModule(
    "src/lib/webhook-deliveries.js",
    { "@/lib/prisma": { prisma }, "@/lib/deliver-webhook": sender, "@/lib/data-box": await dataBox() },
    globals
  );
  return { lib, calls };
}

test("failed deliveries back off over about two days, then stop", async () => {
  const { lib } = await deliveries();
  const now = Date.parse("2026-12-19T12:00:00Z");
  const steady = () => 0.5; // no jitter
  const delays = [1, 2, 3, 4, 5, 6, 7].map((attempts) => lib.nextRetryAt(attempts, now, steady).getTime() - now);
  assert.deepEqual(delays, [60_000, 300_000, 1_800_000, 7_200_000, 21_600_000, 43_200_000, 86_400_000]);
  assert.equal(lib.nextRetryAt(8, now, steady), null);
  // Jitter stays within 10% so queued deliveries do not all hit a recovering endpoint at once.
  for (const random of [0, 0.999]) {
    const delay = lib.nextRetryAt(1, now, () => random).getTime() - now;
    assert.ok(delay >= 54_000 && delay <= 66_000, String(delay));
  }
  assert.equal(lib.MAX_AUTO_ATTEMPTS, 8);
});

test("each outcome leads to the right status", async () => {
  const { lib } = await deliveries();
  const now = Date.parse("2026-12-19T12:00:00Z");
  assert.equal(lib.afterAttempt({ ok: true, attempts: 1 }, now).status, "delivered");
  assert.equal(lib.afterAttempt({ ok: false, reason: "timeout", attempts: 1 }, now).status, "retrying");
  assert.equal(lib.afterAttempt({ ok: false, reason: "timeout", attempts: 8 }, now).status, "failed");
  // Test events report straight back, and a setting only the seller can fix is not hammered.
  assert.equal(lib.afterAttempt({ ok: false, reason: "timeout", attempts: 1, test: true }, now).status, "failed");
  for (const reason of ["not_configured", "invalid_url", "blocked_host"]) assert.equal(lib.afterAttempt({ ok: false, reason, attempts: 1 }, now).status, "failed");
  // An HTTP error is retried like a timeout.
  assert.equal(lib.afterAttempt({ ok: false, attempts: 2 }, now).status, "retrying");
});

test("only undelivered events with a stored body can be sent again", async () => {
  const { lib } = await deliveries();
  assert.equal(lib.canRetry({ status: "failed", payload: "box1:x", attempts: 8 }), true);
  assert.equal(lib.canRetry({ status: "retrying", payload: "box1:x", attempts: 2 }), true);
  assert.equal(lib.canRetry({ status: "delivered", payload: "box1:x", attempts: 1 }), false);
  assert.equal(lib.canRetry({ status: "failed", payload: null, attempts: 3 }), false);
  assert.equal(lib.canRetry({ status: "failed", payload: "box1:x", attempts: lib.MAX_TOTAL_ATTEMPTS }), false);
});

test("stored bodies are sealed to their event and cannot be read with another context or key", async () => {
  const box = await dataBox();
  const sealed = box.sealText('{"customer_email":"buyer@example.com"}', "webhook-body:evt_1");
  assert.match(sealed, /^box1:/);
  assert.ok(!sealed.includes("buyer@example.com"));
  assert.equal(box.openText(sealed, "webhook-body:evt_1"), '{"customer_email":"buyer@example.com"}');
  assert.throws(() => box.openText(sealed, "webhook-body:evt_2"));
  assert.throws(() => box.openText(sealed, "webhook-body:evt_1", { NEXTAUTH_SECRET: "another-secret-entirely-0123456789" }));
});

const url = process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database" : false;

async function scratch() {
  assert.ok(isLocalDatabase(new URL(url)), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 4 }) });
  const tag = randomBytes(6).toString("hex");
  const sellerId = `user_w${tag}`;
  await prisma.user.create({ data: { id: sellerId, email: `${sellerId}@test.invalid`, name: "Seller" } });
  const website = await prisma.website.create({
    data: { ownerId: sellerId, domain: `https://w${tag}.example.com`, webhookUrl: "https://hooks.example.com/quickpay", webhookSecret: `whsec_${tag}` },
    select: { id: true },
  });
  return { prisma, sellerId, websiteId: website.id, tag };
}

test("a replayed Stripe event records and sends its webhook once", { skip }, async () => {
  const { prisma, sellerId, websiteId } = await scratch();
  try {
    const { lib, calls } = await deliveries({ prisma });
    const send = () =>
      lib.recordAndSend({ url: "https://hooks.example.com/quickpay", secret: "whsec_x", event: "payment.completed", data: { sale_id: "s1", customer_email: "buyer@example.com" }, websiteId, sellerId, dedupeKey: "payment.completed:s1", db: prisma });
    const [first, second] = await Promise.all([send(), send()]);
    assert.equal([first, second].filter((result) => result.duplicate).length, 1);
    assert.equal(calls.length, 1);
    const rows = await prisma.webhookDelivery.findMany({ where: { websiteId } });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "delivered");
    assert.match(rows[0].payload, /^box1:/);
    assert.ok(!rows[0].payload.includes("buyer@example.com"), "bodies are stored encrypted");
    assert.equal(JSON.parse(lib.storedBody(rows[0])).id, rows[0].eventId);
    // The event id is the same in the body and the header.
    assert.equal(calls[0].eventId, rows[0].eventId);
  } finally {
    // Users are never deleted (a trigger sends that through the deletion flow), so the deliveries go explicitly:
    // left behind, their due retries would be claimed by the next run's workers.
    await prisma.webhookDelivery.deleteMany({ where: { sellerId } }).catch(() => {});
    await prisma.user.delete({ where: { id: sellerId } }).catch(() => {});
    await prisma.$disconnect();
  }
});

test("a failing endpoint is retried by one worker at a time until it answers, then never again", { skip }, async () => {
  const { prisma, sellerId, websiteId } = await scratch();
  try {
    let up = false;
    const { lib, calls } = await deliveries({ prisma, attempt: () => (up ? { ok: true, status: 204, durationMs: 2 } : { ok: false, status: 500, durationMs: 2 }) });
    const first = await lib.recordAndSend({ url: "https://hooks.example.com/quickpay", secret: "whsec_x", event: "payment.refunded", data: { sale_id: "s2" }, websiteId, sellerId, dedupeKey: "payment.refunded:s2", db: prisma });
    assert.equal(first.ok, false);
    assert.equal(first.state, "retrying");
    let row = await prisma.webhookDelivery.findUnique({ where: { id: first.deliveryId } });
    assert.equal(row.attempts, 1);
    assert.equal(row.lastStatus, 500);
    assert.ok(row.nextAttemptAt > new Date(), "the next attempt waits for the backoff");
    assert.deepEqual((await lib.claimDue(prisma, { now: new Date() })).filter((row) => row.id === first.deliveryId), [], "nothing is due before the backoff ends");

    // Two workers at the same moment: SKIP LOCKED gives the row to one of them.
    const later = new Date(Date.now() + 10 * 60_000);
    const [a, b] = await Promise.all([lib.claimDue(prisma, { now: later }), lib.claimDue(prisma, { now: later })]);
    // Only this test's row counts: the scratch database may hold other sellers' due rows.
    const mine = [...a, ...b].filter((row) => row.id === first.deliveryId);
    assert.equal(mine.length, 1);
    const claimed = mine[0];
    // While claimed, a manual retry is refused instead of sending in parallel.
    assert.deepEqual({ ...(await lib.retryNow(prisma, { deliveryId: claimed.id, sellerId })) }, { error: "busy" });

    up = true;
    const result = await lib.sendClaimed(prisma, claimed);
    assert.equal(result.ok, true);
    row = await prisma.webhookDelivery.findUnique({ where: { id: claimed.id }, include: { attemptsLog: { orderBy: { number: "asc" } } } });
    assert.equal(row.status, "delivered");
    assert.equal(row.attempts, 2);
    assert.deepEqual(row.attemptsLog.map((attempt) => attempt.httpStatus), [500, 204]);
    assert.equal(calls[1].attempt, 2, "retries say which attempt they are");
    assert.deepEqual({ ...(await lib.retryNow(prisma, { deliveryId: claimed.id, sellerId })) }, { error: "delivered" });
    assert.equal(calls.length, 2);

    // Another seller cannot retry it.
    assert.deepEqual({ ...(await lib.retryNow(prisma, { deliveryId: claimed.id, sellerId: "user_someone_else" })) }, { error: "not_found" });
  } finally {
    // Users are never deleted (a trigger sends that through the deletion flow), so the deliveries go explicitly:
    // left behind, their due retries would be claimed by the next run's workers.
    await prisma.webhookDelivery.deleteMany({ where: { sellerId } }).catch(() => {});
    await prisma.user.delete({ where: { id: sellerId } }).catch(() => {});
    await prisma.$disconnect();
  }
});

test("a retry claimed by a worker that stopped mid-run (a restart) goes out once its lease ends, exactly once", { skip }, async () => {
  const { prisma, sellerId, websiteId } = await scratch();
  try {
    const { lib, calls } = await deliveries({ prisma, attempt: (n) => (n === 1 ? { ok: false, status: 503, durationMs: 2 } : { ok: true, status: 200, durationMs: 2 }) });
    const first = await lib.recordAndSend({ url: "https://hooks.example.com/quickpay", secret: "whsec_x", event: "payment.completed", data: { sale_id: "restart" }, websiteId, sellerId, dedupeKey: "payment.completed:restart", db: prisma });
    assert.equal(first.state, "retrying");
    const mine = (rows) => rows.filter((row) => row.id === first.deliveryId);

    // A worker claims the due retry, then its process dies before sending.
    const due = new Date(Date.now() + 10 * 60_000);
    assert.equal(mine(await lib.claimDue(prisma, { now: due })).length, 1);
    assert.equal(calls.length, 1);

    // Until the lease ends, no other run takes it, so a slow worker is never doubled.
    assert.equal(mine(await lib.claimDue(prisma, { now: new Date(due.getTime() + lib.LEASE_MS - 1_000) })).length, 0);
    assert.deepEqual({ ...(await lib.retryNow(prisma, { deliveryId: first.deliveryId, sellerId })) }, { error: "busy" });

    // After it, the next run (the 5-minute cron or the restarted bot's poll) picks it up and sends it once.
    const after = new Date(due.getTime() + lib.LEASE_MS + 1_000);
    const [a, b] = await Promise.all([lib.claimDue(prisma, { now: after }), lib.claimDue(prisma, { now: after })]);
    const claimed = mine([...a, ...b]);
    assert.equal(claimed.length, 1);
    assert.equal((await lib.sendClaimed(prisma, claimed[0])).ok, true);
    const row = await prisma.webhookDelivery.findUnique({ where: { id: first.deliveryId }, include: { attemptsLog: true } });
    assert.equal(row.status, "delivered");
    assert.equal(row.attempts, 2);
    assert.equal(row.lockedUntil, null);
    assert.equal(row.attemptsLog.length, 2);
    assert.equal(calls.length, 2);
    assert.equal(mine(await lib.claimDue(prisma, { now: new Date(after.getTime() + 86_400_000) })).length, 0, "a delivered event is never claimed again");
  } finally {
    await prisma.webhookDelivery.deleteMany({ where: { sellerId } }).catch(() => {});
    await prisma.user.delete({ where: { id: sellerId } }).catch(() => {});
    await prisma.$disconnect();
  }
});

test("a failure while recording an attempt leaves nothing half written, so the event is sent once more and then never again", { skip }, async () => {
  const { prisma, sellerId, websiteId } = await scratch();
  try {
    const { lib, calls } = await deliveries({ prisma, attempt: () => ({ ok: true, status: 200, durationMs: 2 }) });
    // The connection drops after the attempt row is written and before the delivery is updated.
    let failures = 1;
    const delegate = (tx, name) => new Proxy(tx[name], {
      get: (target, key) => (key === "update" && failures-- > 0 ? async () => { throw new Error("connection lost"); } : target[key]),
    });
    const flaky = new Proxy(prisma, {
      get: (target, key) => key === "$transaction"
        ? (run) => target.$transaction((tx) => run(new Proxy(tx, { get: (t, k) => (k === "webhookDelivery" ? delegate(t, k) : t[k]) })))
        : target[key],
    });
    const quiet = console.error;
    console.error = () => {};
    let first;
    try {
      first = await lib.recordAndSend({ url: "https://hooks.example.com/quickpay", secret: "whsec_x", event: "payment.completed", data: { sale_id: "torn" }, websiteId, sellerId, dedupeKey: "payment.completed:torn", db: flaky });
    } finally {
      console.error = quiet;
    }
    assert.equal(first.reason, "error");
    let row = await prisma.webhookDelivery.findUnique({ where: { id: first.deliveryId }, include: { attemptsLog: true } });
    assert.equal(row.attempts, 0);
    assert.equal(row.attemptsLog.length, 0, "the attempt row was rolled back with the failed update");

    const mine = (rows) => rows.filter((r) => r.id === first.deliveryId);
    const later = new Date(Date.now() + lib.LEASE_MS + 1_000);
    const [claimed] = mine(await lib.claimDue(prisma, { now: later }));
    assert.ok(claimed);
    assert.equal((await lib.sendClaimed(prisma, claimed)).ok, true);
    row = await prisma.webhookDelivery.findUnique({ where: { id: first.deliveryId }, include: { attemptsLog: true } });
    assert.equal(row.status, "delivered");
    assert.equal(row.attempts, 1);
    assert.equal(row.attemptsLog.length, 1);
    assert.equal(mine(await lib.claimDue(prisma, { now: new Date(later.getTime() + 86_400_000) })).length, 0);
    assert.equal(calls.length, 2, "sent once more after the failure, then never again");
  } finally {
    await prisma.webhookDelivery.deleteMany({ where: { sellerId } }).catch(() => {});
    await prisma.user.delete({ where: { id: sellerId } }).catch(() => {});
    await prisma.$disconnect();
  }
});

test("a delivery whose next attempt number is already logged still moves on instead of being sent forever", { skip }, async () => {
  const { prisma, sellerId, websiteId } = await scratch();
  try {
    const { lib, calls } = await deliveries({ prisma, attempt: () => ({ ok: false, status: 503, durationMs: 2 }) });
    const first = await lib.recordAndSend({ url: "https://hooks.example.com/quickpay", secret: "whsec_x", event: "payment.completed", data: { sale_id: "poisoned" }, websiteId, sellerId, dedupeKey: "payment.completed:poisoned", db: prisma });
    assert.equal(first.state, "retrying");
    // Left by a failure between the two writes before they shared a transaction.
    await prisma.webhookDeliveryAttempt.create({ data: { deliveryId: first.deliveryId, number: 2, httpStatus: 503 } });

    let at = Date.now();
    for (const expected of [2, 3]) {
      at += 2 * 86_400_000;
      const due = (await lib.claimDue(prisma, { now: new Date(at) })).find((row) => row.id === first.deliveryId);
      assert.ok(due, `attempt ${expected} is due`);
      await lib.sendClaimed(prisma, due);
      const row = await prisma.webhookDelivery.findUnique({ where: { id: first.deliveryId }, include: { attemptsLog: true } });
      assert.equal(row.attempts, expected);
      assert.equal(row.attemptsLog.length, expected);
    }
    assert.equal(calls.length, 3, "one send per attempt, never the same attempt again");
  } finally {
    await prisma.webhookDelivery.deleteMany({ where: { sellerId } }).catch(() => {});
    await prisma.user.delete({ where: { id: sellerId } }).catch(() => {});
    await prisma.$disconnect();
  }
});

test("a manual retry numbers its attempt after one a worker finished between the read and the claim", { skip }, async () => {
  const { prisma, sellerId, websiteId } = await scratch();
  try {
    const { lib } = await deliveries({ prisma, attempt: () => ({ ok: false, status: 500, durationMs: 2 }) });
    const first = await lib.recordAndSend({ url: "https://hooks.example.com/quickpay", secret: "whsec_x", event: "payment.completed", data: { sale_id: "race" }, websiteId, sellerId, dedupeKey: "payment.completed:race", db: prisma });
    assert.equal(first.state, "retrying");

    // A database whose claim lets a worker's attempt land first, as a slow claim would in production.
    let raced = false;
    const worker = async () => {
      if (raced) return;
      raced = true;
      const row = await prisma.webhookDelivery.update({ where: { id: first.deliveryId }, data: { attempts: { increment: 1 } }, select: { attempts: true } });
      await prisma.webhookDeliveryAttempt.create({ data: { deliveryId: first.deliveryId, number: row.attempts, httpStatus: 500 } });
    };
    const deliveriesApi = new Proxy(prisma.webhookDelivery, {
      get: (target, prop) => (prop === "updateMany" ? async (args) => { await worker(); return target.updateMany(args); } : typeof target[prop] === "function" ? target[prop].bind(target) : target[prop]),
    });
    const db = new Proxy(prisma, { get: (target, prop) => (prop === "webhookDelivery" ? deliveriesApi : typeof target[prop] === "function" ? target[prop].bind(target) : target[prop]) });

    const { result } = await lib.retryNow(db, { deliveryId: first.deliveryId, sellerId });
    assert.equal(result.ok, false);
    const log = await prisma.webhookDeliveryAttempt.findMany({ where: { deliveryId: first.deliveryId }, orderBy: { number: "asc" } });
    assert.deepEqual(log.map((attempt) => [attempt.number, attempt.manual]), [[1, false], [2, false], [3, true]]);
  } finally {
    // Users are never deleted (a trigger sends that through the deletion flow), so the deliveries go explicitly:
    // left behind, their due retries would be claimed by the next run's workers.
    await prisma.webhookDelivery.deleteMany({ where: { sellerId } }).catch(() => {});
    await prisma.user.delete({ where: { id: sellerId } }).catch(() => {});
    await prisma.$disconnect();
  }
});

test("retries use the website's current address and give up when it was removed", { skip }, async () => {
  const { prisma, sellerId, websiteId } = await scratch();
  try {
    const { lib, calls } = await deliveries({ prisma, attempt: (n) => (n === 1 ? { ok: false, reason: "timeout" } : { ok: true, status: 200 }) });
    const first = await lib.recordAndSend({ url: "https://old.example.com/hook", secret: "whsec_old", event: "payment.completed", data: { sale_id: "s3" }, websiteId, sellerId, dedupeKey: "payment.completed:s3", db: prisma });
    await prisma.website.update({ where: { id: websiteId }, data: { webhookUrl: "https://new.example.com/hook", webhookSecret: "whsec_new" } });
    const due = (await lib.claimDue(prisma, { now: new Date(Date.now() + 10 * 60_000) })).find((row) => row.id === first.deliveryId);
    await lib.sendClaimed(prisma, due);
    assert.equal(calls[1].url, "https://new.example.com/hook");
    assert.equal(calls[1].secret, "whsec_new");

    const second = await lib.recordAndSend({ url: "https://new.example.com/hook", secret: "whsec_new", event: "payment.completed", data: { sale_id: "s4" }, websiteId, sellerId, dedupeKey: "payment.completed:s4", db: prisma });
    assert.ok(second.deliveryId && first.deliveryId);
    await prisma.webhookDelivery.update({ where: { id: second.deliveryId }, data: { status: "retrying", nextAttemptAt: new Date(Date.now() - 1000) } });
    await prisma.website.update({ where: { id: websiteId }, data: { webhookUrl: null } });
    const again = (await lib.claimDue(prisma, { now: new Date() })).find((row) => row.id === second.deliveryId);
    const result = await lib.sendClaimed(prisma, again);
    assert.equal(result.reason, "not_configured");
    const row = await prisma.webhookDelivery.findUnique({ where: { id: again.id } });
    assert.equal(row.status, "failed");
    // Calls: the first event, its retry, the second event's own first attempt. Nothing once the address is gone.
    assert.equal(calls.length, 3, "nothing is sent without an address");
  } finally {
    // Users are never deleted (a trigger sends that through the deletion flow), so the deliveries go explicitly:
    // left behind, their due retries would be claimed by the next run's workers.
    await prisma.webhookDelivery.deleteMany({ where: { sellerId } }).catch(() => {});
    await prisma.user.delete({ where: { id: sellerId } }).catch(() => {});
    await prisma.$disconnect();
  }
});

test("history is bounded: delivered bodies go after 3 days, rows after the plan's window", { skip }, async () => {
  const { prisma, sellerId, websiteId } = await scratch();
  try {
    const { lib } = await deliveries({ prisma });
    const day = 86_400_000;
    const make = (ageDays, status) =>
      prisma.webhookDelivery.create({
        data: { websiteId, sellerId, eventId: `evt_${randomBytes(8).toString("hex")}`, event: "payment.completed", status, payload: "box1:sealed", createdAt: new Date(Date.now() - ageDays * day) },
        select: { id: true },
      });
    const fresh = await make(1, "delivered");
    const settled = await make(4, "delivered");
    const old = await make(8, "failed");
    const waiting = await make(8, "retrying");
    await lib.pruneDeliveries(prisma);
    const rows = new Map((await prisma.webhookDelivery.findMany({ where: { websiteId } })).map((row) => [row.id, row]));
    assert.equal(rows.get(fresh.id).payload, "box1:sealed");
    assert.equal(rows.get(settled.id).payload, null, "a delivered body is cleared after 3 days");
    assert.equal(rows.has(old.id), false, "Free keeps 7 days");
    assert.equal(rows.has(waiting.id), true, "a delivery still being retried is kept");

    // Deleting the account removes its delivery history with it.
    await prisma.user.update({ where: { id: sellerId }, data: { deletedAt: new Date() } });
    assert.equal(await prisma.webhookDelivery.count({ where: { sellerId } }), 0);
  } finally {
    // Users are never deleted (a trigger sends that through the deletion flow), so the deliveries go explicitly:
    // left behind, their due retries would be claimed by the next run's workers.
    await prisma.webhookDelivery.deleteMany({ where: { sellerId } }).catch(() => {});
    await prisma.user.delete({ where: { id: sellerId } }).catch(() => {});
    await prisma.$disconnect();
  }
});
