import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";

import pg from "pg";

import { loadModule } from "./helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

// A database of its own: claimDue takes due deliveries from every seller, so it must not meet other test files' rows.
const url = process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database on a server where the user may create databases" : false;
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const NAME = `qp_fair_${process.pid}`;
let freshUrl;
let prisma;
let lib;

async function withClient(connectionString, fn) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

before(async () => {
  if (skip) return;
  const parsed = new URL(url);
  assert.ok(isLocalDatabase(parsed), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  await withClient(url, async (client) => {
    await client.query(`DROP DATABASE IF EXISTS "${NAME}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${NAME}"`);
  });
  parsed.pathname = `/${NAME}`;
  parsed.search = "";
  freshUrl = parsed.toString();
  const migrated = await new Promise((resolve) =>
    execFile(process.execPath, ["scripts/migrate.mjs"], { cwd: ROOT, env: { PATH: process.env.PATH, DATABASE_URL: freshUrl, DATABASE_SSL: "disable", DOTENV_CONFIG_PATH: "/dev/null" } }, (error, stdout, stderr) =>
      resolve({ code: error ? error.code ?? 1 : 0, out: stdout + stderr })
    )
  );
  assert.equal(migrated.code, 0, migrated.out);
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: freshUrl, max: 4 }) });
  const env = { NEXTAUTH_SECRET: "test-secret-for-the-data-box-0123456789" };
  const globals = { process: { env }, Buffer, URL, setTimeout, clearTimeout, Math, JSON };
  lib = await loadModule("src/lib/webhook-deliveries.js", {
    "@/lib/prisma": { prisma },
    "@/lib/deliver-webhook": { attemptWebhook: async () => ({ ok: true, status: 200 }), newEventId: () => `evt_${crypto.randomBytes(8).toString("hex")}`, webhookBody: () => "{}" },
    "@/lib/data-box": await loadModule("src/lib/data-box.js", { "node:crypto": crypto }, globals),
    "@/lib/plan-features": { quickpayLimits: () => ({ webhookHistoryDays: 30 }), PLAN_FIELDS: {} },
  }, globals);
});

after(async () => {
  if (skip || !freshUrl) return;
  await prisma?.$disconnect();
  await withClient(url, (client) => client.query(`DROP DATABASE IF EXISTS "${NAME}" WITH (FORCE)`));
});

// Written the way Prisma writes this timestamp(3) column (UTC wall time), so it compares with claimDue's own
// parameters whatever the scratch server's time zone is.
const utc = (ms) => new Date(ms).toISOString().replace("Z", "");

async function seller(name, websites, perWebsite, minutesAgo) {
  await withClient(freshUrl, async (client) => {
    await client.query(`INSERT INTO quicksystems.users (id, email, "updatedAt") VALUES ($1, $2, now())`, [name, `${name}@example.test`]);
    for (let w = 0; w < websites; w += 1) {
      const website = `${name}_web${w}`;
      await client.query(`INSERT INTO quicksystems.websites (id, "ownerId", domain, "updatedAt") VALUES ($1, $2, $3, now())`, [website, name, `https://${website}.example`]);
      for (let i = 0; i < perWebsite; i += 1) {
        await client.query(
          `INSERT INTO quicksystems.webhook_deliveries (id, "websiteId", "sellerId", "eventId", event, status, attempts, "nextAttemptAt", payload)
           VALUES ($1, $2, $3, $4, 'payment.completed', 'retrying', 1, $5::timestamp, 'box1:x')`,
          [`whd_${website}_${i}`, website, name, `evt_${website}_${i}`, utc(Date.now() - (minutesAgo - i * 0.01) * 60_000)]
        );
      }
    }
  });
}

const sellersOf = (rows) => rows.map((row) => row.websiteId.split("_web")[0]);
const count = (list, name) => list.filter((value) => value === name).length;

test("one seller's backlog of slow endpoints on many websites cannot take every slot of a claim", { skip }, async () => {
  // The flooding seller's deliveries are all older than the others', so oldest-first alone would give it every slot.
  await seller("flood", 6, 20, 600);
  await seller("quiet", 1, 2, 5);
  await seller("other", 2, 1, 3);

  const first = await lib.claimDue(prisma, { limit: 10 });
  const owners = sellersOf(first);
  assert.equal(first.length, 10);
  assert.equal(count(owners, "quiet"), 2, "the quiet seller's retries go out in the first batch");
  assert.equal(count(owners, "other"), 2);
  assert.equal(count(owners, "flood"), 6, "the rest of the batch still goes to the backlog");

  // Claimed rows are leased: the next claim takes the next ones, now only the flooding seller's are due.
  const second = await lib.claimDue(prisma, { limit: 10 });
  assert.equal(second.length, 10);
  assert.deepEqual([...new Set(sellersOf(second))], ["flood"], "a lone backlog still drains at full speed");
  assert.equal(new Set([...first, ...second].map((row) => row.id)).size, 20, "nothing is claimed twice");
});

test("two workers claiming at once never take the same delivery", { skip }, async () => {
  const [a, b] = await Promise.all([lib.claimDue(prisma, { limit: 15 }), lib.claimDue(prisma, { limit: 15 })]);
  const ids = [...a, ...b].map((row) => row.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 30, "rows one worker holds are skipped, not waited for, so both fill their batch");
});
