import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));

function recorder() {
  const lines = [];
  return { lines, log: { info: (...a) => lines.push(["info", a.join(" ")]), warn: (...a) => lines.push(["warn", a.join(" ")]), error: (...a) => lines.push(["error", a.join(" ")]) } };
}

async function jobs({ overdue = 0, webhooks = { sent: 0, failed: 0 }, exports = { queued: 0, built: 0, failed: 0 }, failWebhooks = false, stripe = false, staleHolds = 0 } = {}) {
  const calls = [];
  const db = {
    webhookDelivery: { count: async (args) => (calls.push(["count", args]), overdue) },
  };
  const lib = await loadModule("src/lib/jobs.js", {
    "next/server": { after: (fn) => calls.push(["after", fn]) },
    "@/lib/prisma": { prisma: db },
    "@/lib/webhook-deliveries": {
      runDueDeliveries: async (_db, options) => {
        calls.push(["webhooks", options]);
        if (failWebhooks) throw new Error("database is down");
        return webhooks;
      },
      pruneDeliveries: async () => (calls.push(["prune-webhooks"]), { removed: 2 }),
    },
    "@/lib/scheduled-exports": {
      runDueExports: async (_db, options) => (calls.push(["exports", options]), exports),
      pruneExports: async () => (calls.push(["prune-exports"]), { removed: 1 }),
    },
    "@/lib/team": { pruneTeamData: async () => calls.push(["prune-team"]) },
    "@/lib/role-subscription-sync": {
      reconcileRoleSubscriptionCheckouts: async () => (calls.push(["reconcile-subscriptions"]), { checked: 0, recorded: 0, expired: 0, failed: 0 }),
    },
    "@/lib/stripe": { isStripeConfigured: () => stripe },
    "@/lib/product-stock": { sweepStockHolds: async () => (calls.push(["stock"]), staleHolds) },
  }, { Math, JSON, Object, Number });
  return { lib, db, calls };
}

test("the 5-minute run sends due retries and exports without the clean-up, and says what it did", async () => {
  const { lib, db, calls } = await jobs({ webhooks: { sent: 3, failed: 1 } });
  const { lines, log } = recorder();
  const result = await lib.runJobs({ budgetMs: 90_000, maintain: false, db, source: "cron-5m", log });
  assert.deepEqual(plain(result), { overdue: 0, webhooks: { sent: 3, failed: 1 }, exports: { queued: 0, built: 0, failed: 0 } });
  assert.deepEqual(calls.map(([name]) => name), ["count", "webhooks", "exports", "stock"], "no pruning outside the daily run");
  assert.equal(calls[1][1].budgetMs, 45_000, "webhooks get half the budget");
  assert.equal(lines.length, 1);
  assert.equal(lines[0][0], "info");
  assert.match(lines[0][1], /^\[jobs\] source=cron-5m webhooks sent=3 failed=1 /);
});

test("cron runs warn about retries no run has reached for 15 minutes, counted before they run", async () => {
  const { lib, db, calls } = await jobs({ overdue: 4, webhooks: { sent: 4, failed: 0 } });
  const { lines, log } = recorder();
  const now = Date.now();
  await lib.runJobs({ maintain: false, db, source: "cron-5m", log });
  const [, args] = calls[0];
  assert.deepEqual(plain(args.where.status), { in: ["pending", "retrying"] });
  const cutoff = args.where.nextAttemptAt.lt.getTime();
  assert.ok(Math.abs(now - lib.OVERDUE_AFTER_MS - cutoff) < 1_000, "the cutoff is 15 minutes ago");
  assert.equal(lib.OVERDUE_AFTER_MS, 15 * 60_000);
  assert.deepEqual(lines[0], ["warn", "[jobs] 4 webhook retries are more than 15 minutes overdue (source=cron-5m)"]);
});

test("runs after the bot's polls skip the overdue count and stay quiet when nothing was due", async () => {
  const { lib, db, calls } = await jobs();
  const { lines, log } = recorder();
  const result = await lib.runJobs({ db, source: "kick", log });
  assert.equal(result.overdue, undefined);
  assert.ok(!calls.some(([name]) => name === "count"));
  assert.deepEqual(lines, []);
});

test("the daily fallback also prunes, and one failing part does not stop the others", async () => {
  const { lib, db, calls } = await jobs({ failWebhooks: true, exports: { queued: 1, built: 1, failed: 0 } });
  const { lines, log } = recorder();
  const result = await lib.runJobs({ budgetMs: 240_000, maintain: true, db, source: "cron-daily", log });
  assert.deepEqual(calls.map(([name]) => name), ["count", "webhooks", "exports", "stock", "prune-webhooks", "prune-exports", "prune-team"]);
  assert.deepEqual(plain(result.pruned), { webhooks: 2, exports: 1 });
  assert.equal(result.webhooks, undefined);
  assert.deepEqual(lines[0], ["error", "[jobs] webhook retries failed: database is down"]);
  assert.match(lines[1][1], /^\[jobs\] source=cron-daily webhooks sent=0 failed=0 exports=\{"queued":1,"built":1,"failed":0\}/);
});

test("maintenance reads back role subscription checkouts whose webhooks never arrived, only with Stripe configured", async () => {
  const off = await jobs();
  await off.lib.runJobs({ maintain: true, db: off.db, source: "cron-daily", log: recorder().log });
  assert.ok(!off.calls.some(([name]) => name === "reconcile-subscriptions"));

  const on = await jobs({ stripe: true });
  const result = await on.lib.runJobs({ maintain: true, db: on.db, source: "cron-daily", log: recorder().log });
  assert.equal(on.calls.at(-1)[0], "reconcile-subscriptions", "after the clean-up");
  assert.deepEqual(plain(result.roleSubscriptions), { checked: 0, recorded: 0, expired: 0, failed: 0 });

  const short = await jobs({ stripe: true });
  await short.lib.runJobs({ maintain: false, db: short.db, source: "cron-5m", log: recorder().log });
  assert.ok(!short.calls.some(([name]) => name === "reconcile-subscriptions"), "not on the 5-minute run");
});

test("the bot's polls start at most one short run every 30 seconds per server", async () => {
  const { lib, calls } = await jobs();
  const t = 1_800_000_000_000;
  assert.equal(lib.kickJobs(t), true);
  assert.equal(lib.kickJobs(t + 29_000), false);
  assert.equal(lib.kickJobs(t + 30_000), true);
  assert.equal(calls.filter(([name]) => name === "after").length, 2);
});

async function cronRoute(path) {
  const env = { CRON_SECRET: "s3cret-value" };
  const runs = [];
  const route = await loadModule(path, {
    "@/lib/cron-auth": await loadModule("src/lib/cron-auth.js", { "node:crypto": crypto }, { process: { env } }),
    "@/lib/jobs": { runJobs: async (options) => (runs.push(options), { webhooks: { sent: 1, failed: 0 } }) },
  }, { process: { env } });
  const call = (authorization) => route.GET(new Request(`https://quickpay.test/${path}`, { headers: authorization ? { authorization } : {} }));
  return { route, runs, call };
}

test("both job crons answer only Vercel Cron's bearer secret", async () => {
  for (const path of ["src/app/api/cron/retries/route.js", "src/app/api/cron/jobs/route.js"]) {
    const { runs, call } = await cronRoute(path);
    assert.equal((await call(null)).status, 401, path);
    assert.equal((await call("Bearer wrong")).status, 401, path);
    assert.equal((await call("s3cret-value")).status, 401, path);
    assert.equal(runs.length, 0, path);
    const ok = await call("Bearer s3cret-value");
    assert.equal(ok.status, 200, path);
    assert.deepEqual((await ok.json()).webhooks, { sent: 1, failed: 0 });
    assert.equal(runs.length, 1, path);
  }
});

test("without CRON_SECRET the job crons refuse every request", async () => {
  const lib = await loadModule("src/lib/cron-auth.js", { "node:crypto": crypto }, { process: { env: {} } });
  const request = new Request("https://quickpay.test/api/cron/retries", { headers: { authorization: "Bearer " } });
  assert.equal(lib.cronAuthorised(request), false);
  assert.equal(lib.cronAuthorised(new Request("https://quickpay.test/", { headers: { authorization: "Bearer undefined" } })), false);
});

test("the 5-minute cron runs without the clean-up and the daily one runs with it", async () => {
  const retries = await cronRoute("src/app/api/cron/retries/route.js");
  await retries.call("Bearer s3cret-value");
  assert.deepEqual(plain(retries.runs[0]), { budgetMs: 90_000, maintain: false, source: "cron-5m" });
  assert.ok(retries.route.maxDuration > 90, "the function outlives its budget");

  const daily = await cronRoute("src/app/api/cron/jobs/route.js");
  await daily.call("Bearer s3cret-value");
  assert.deepEqual(plain(daily.runs[0]), { budgetMs: 240_000, maintain: true, source: "cron-daily" });
  assert.ok(daily.route.maxDuration > 240);
});

test("Vercel runs the retry cron every 5 minutes and keeps the daily fallback", async () => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  const schedule = Object.fromEntries(config.crons.map((cron) => [cron.path, cron.schedule]));
  assert.equal(schedule["/api/cron/retries"], "*/5 * * * *");
  assert.equal(schedule["/api/cron/jobs"], "15 5 * * *");
});

test("a run keeps claiming batches until nothing is due or its budget is spent", async () => {
  const lib = await loadModule("src/lib/webhook-deliveries.js", {
    "@/lib/prisma": { prisma: {} },
    "@/lib/deliver-webhook": { newEventId: () => "evt", webhookBody: () => "{}", attemptWebhook: async () => ({ ok: true }) },
    "@/lib/data-box": { DataBoxError: class extends Error {}, openText: (v) => v, sealText: (v) => v },
  }, { process: { env: {} }, Buffer, URL, setTimeout, clearTimeout, Math, JSON });
  // Three batches, the last one partial, then nothing: every row goes out once.
  const batches = [[1, 2], [3, 4], [5]];
  const sent = [];
  const db = {
    $queryRaw: async () => (batches.shift() || []).map((n) => ({ id: `d${n}`, websiteId: "w", eventId: `e${n}`, event: "payment.completed", attempts: 1, test: false, payload: null })),
    website: { findUnique: async () => null },
    webhookDelivery: { update: async ({ where }) => (sent.push(where.id), {}) },
  };
  const result = await lib.runDueDeliveries(db, { budgetMs: 10_000, batch: 2 });
  assert.deepEqual(plain(result), { sent: 0, failed: 5 }, "every claimed row is handled, here given up for want of an address");
  assert.deepEqual(sent, ["d1", "d2", "d3", "d4", "d5"]);
});

test("every run releases stock holds whose checkout expiry passed without word from Stripe", async () => {
  const { lib, db, calls } = await jobs({ staleHolds: 3 });
  const result = await lib.runJobs({ db, source: "kick", log: recorder().log });
  assert.ok(calls.some(([name]) => name === "stock"));
  assert.equal(result.stockHolds, 3);
  const quiet = await jobs();
  assert.equal((await quiet.lib.runJobs({ db: quiet.db, source: "kick", log: recorder().log })).stockHolds, undefined);
});

test("a delivery whose attempt breaks every time uses up its attempts instead of coming back for ever", async () => {
  const lib = await loadModule("src/lib/webhook-deliveries.js", {
    "@/lib/prisma": { prisma: {} },
    "@/lib/deliver-webhook": { newEventId: () => "evt", webhookBody: () => "{}", attemptWebhook: async () => ({ ok: true }) },
    "@/lib/data-box": { DataBoxError: class extends Error {}, openText: (v) => v, sealText: (v) => v },
  }, { process: { env: {} }, Buffer, URL, setTimeout, clearTimeout, Math, JSON, console: { error() {} } });
  const row = { id: "d1", websiteId: "w", eventId: "e1", event: "payment.completed", attempts: 0, test: false, status: "pending", payload: "{}" };
  const db = {
    $queryRaw: async () => (due && ["pending", "retrying"].includes(row.status) ? ((due = false), [{ ...row }]) : []),
    website: { findUnique: async () => { throw new Error("secret cannot be read"); } },
    webhookDelivery: { updateMany: async ({ where, data }) => (where.attempts === row.attempts ? (Object.assign(row, data), { count: 1 }) : { count: 0 }) },
  };
  let due = true;
  await lib.runDueDeliveries(db, { budgetMs: 1_000 });
  assert.equal(row.attempts, 1);
  assert.equal(row.status, "retrying");
  assert.ok(row.nextAttemptAt > new Date());
  assert.equal(row.lockedUntil, null);
  for (let run = 0; run < 50 && row.status === "retrying"; run += 1) {
    due = true;
    await lib.runDueDeliveries(db, { budgetMs: 1_000 });
  }
  assert.equal(row.status, "failed");
  assert.equal(row.nextAttemptAt, null);
});
