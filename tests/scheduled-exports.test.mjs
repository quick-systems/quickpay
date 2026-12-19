import assert from "node:assert/strict";
import crypto, { randomBytes } from "node:crypto";
import zlib from "node:zlib";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

const ENV = { NEXTAUTH_SECRET: "test-secret-for-the-data-box-0123456789" };
const globals = { process: { env: ENV }, Buffer, Intl, Math, JSON, URL };
const periods = await loadModule("src/lib/export-periods.js", {}, { Intl, Math });
const iso = (date) => new Date(date).toISOString();

async function exportsLib(prisma = {}, notices = []) {
  const dataBox = await loadModule("src/lib/data-box.js", { "node:crypto": crypto }, globals);
  const salesCsv = await loadModule("src/lib/sales-csv.js", {
    "@/components/dash/sales/status": { deliveryStatus: (sale) => (sale.delivered ? "delivered" : "pending") },
  });
  return loadModule(
    "src/lib/scheduled-exports.js",
    {
      "node:zlib": zlib,
      "@/lib/prisma": { prisma },
      "@/lib/data-box": dataBox,
      "@/lib/sales-csv": salesCsv,
      "@/lib/notices": {
        discordIdsFor: async (ids) => new Map(ids.map((id) => [id, `discord_${id}`])),
        enqueueNotices: async (_db, list) => notices.push(...list),
      },
      "@/lib/export-periods": periods,
    },
    globals
  );
}

test("periods follow the seller's time zone through daylight saving changes", () => {
  // Warsaw moves its clocks forward on 29 March 2026: that day has 23 hours.
  const day = periods.periodStart("daily", "Europe/Warsaw", new Date("2026-03-29T12:00:00Z"));
  assert.equal(iso(day), "2026-03-28T23:00:00.000Z");
  assert.equal(iso(periods.nextPeriodStart("daily", "Europe/Warsaw", day)), "2026-03-29T22:00:00.000Z");
  // And back on 25 October: 25 hours.
  const autumn = periods.periodStart("daily", "Europe/Warsaw", new Date("2026-10-25T12:00:00Z"));
  assert.equal(iso(autumn), "2026-10-24T22:00:00.000Z");
  assert.equal(iso(periods.nextPeriodStart("daily", "Europe/Warsaw", autumn)), "2026-10-25T23:00:00.000Z");
  // Weeks run Monday to Sunday.
  assert.equal(iso(periods.periodStart("weekly", "UTC", new Date("2026-12-19T15:00:00Z"))), "2026-12-14T00:00:00.000Z");
  assert.equal(iso(periods.periodStart("monthly", "America/New_York", new Date("2026-12-19T15:00:00Z"))), "2026-12-01T05:00:00.000Z");
});

test("a run an hour after a period ends covers exactly that period", () => {
  const first = periods.firstRunAt("monthly", "UTC", new Date("2026-12-19T15:00:00Z"));
  assert.equal(iso(first), "2027-01-01T01:00:00.000Z");
  const run = periods.periodForRun("monthly", "UTC", first);
  assert.deepEqual([iso(run.start), iso(run.end), iso(run.nextRunAt)], ["2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z", "2027-02-01T01:00:00.000Z"]);
  const weekly = periods.periodForRun("weekly", "Europe/Warsaw", periods.firstRunAt("weekly", "Europe/Warsaw", new Date("2026-12-19T15:00:00Z")));
  assert.deepEqual([iso(weekly.start), iso(weekly.end)], ["2026-12-13T23:00:00.000Z", "2026-12-20T23:00:00.000Z"]);
});

test("schedules accept only known kinds, frequencies and time zones, and plans cap how many run", async () => {
  const lib = await exportsLib();
  assert.ok(lib.scheduleInput({ kind: "orders", frequency: "daily" }).error);
  assert.ok(lib.scheduleInput({ kind: "sales", frequency: "hourly" }).error);
  assert.ok(lib.scheduleInput({ kind: "sales", frequency: "daily", timezone: "Mars/Olympus" }).error);
  assert.ok(lib.scheduleInput({ kind: "sales", frequency: "daily", scope: "some" }).error);
  assert.deepEqual(JSON.parse(JSON.stringify(lib.scheduleInput({ kind: "sales", frequency: "weekly", timezone: "Europe/Warsaw" }, { locale: "pl" }).data)), {
    kind: "sales",
    frequency: "weekly",
    scope: "period",
    timezone: "Europe/Warsaw",
    notify: true,
    locale: "pl",
  });
  const schedules = [1, 2, 3, 4].map((n) => ({ id: `exs_${n}`, createdAt: new Date(Date.UTC(2026, 0, n)) }));
  assert.deepEqual([...lib.scheduleSeats(schedules, { accountType: "PRO" }).covered], ["exs_1", "exs_2", "exs_3"]);
  assert.equal(lib.scheduleSeats(schedules, { accountType: "BASIC" }).covered.size, 0);
  assert.equal(lib.fileName({ kind: "sales", periodStart: new Date("2026-12-01T00:00:00Z"), periodEnd: new Date("2027-01-01T00:00:00Z") }), "quickpay-sales-2026-12-01-to-2026-12-31.csv");
  assert.equal(lib.fileName({ kind: "affiliate_referrals", periodStart: new Date("2026-12-17T23:00:00Z"), periodEnd: new Date("2026-12-18T23:00:00Z") }, "Europe/Warsaw"), "quickpay-affiliate-commissions-2026-12-18.csv");
});

const url = process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database" : false;

test("due schedules make one encrypted file per period from every sale, even when workers overlap", { skip }, async () => {
  assert.ok(isLocalDatabase(new URL(url)));
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 6 }) });
  const tag = randomBytes(5).toString("hex");
  const pro = `user_p${tag}`;
  const free = `user_f${tag}`;
  const notices = [];
  try {
    await prisma.user.create({ data: { id: pro, email: `${pro}@test.invalid`, name: "Pro", accountType: "PRO" } });
    await prisma.user.create({ data: { id: free, email: `${free}@test.invalid`, name: "Free" } });
    const day = 86_400_000;
    const today = Date.UTC(2026, 11, 19);
    // Two days in a row, then one sale outside both.
    const sales = [
      [today - 2 * day + 3_600_000, "Two days ago"],
      [today - day + 7_200_000, "Yesterday"],
      [today - day + 9_000_000, "Yesterday too"],
      [today - 10 * day, "Long ago"],
    ];
    for (const [at, item] of sales) {
      await prisma.sale.create({ data: { sellerId: pro, source: "WEBSITE", itemName: item, amount: 5, currency: "EUR", createdAt: new Date(at) } });
    }
    const lib = await exportsLib(prisma, notices);
    const schedule = await prisma.exportSchedule.create({
      data: { sellerId: pro, kind: "sales", frequency: "daily", timezone: "UTC", nextRunAt: new Date(today - day + 3_600_000), createdById: pro },
    });
    const freeSchedule = await prisma.exportSchedule.create({
      data: { sellerId: free, kind: "sales", frequency: "daily", timezone: "UTC", nextRunAt: new Date(today - day + 3_600_000), createdById: free },
    });

    const now = new Date(today + 2 * 3_600_000);
    const [a, b] = await Promise.all([lib.queueDueFiles(prisma, now), lib.queueDueFiles(prisma, now)]);
    assert.equal(a + b, 2, "two missed days, queued once");
    assert.equal(await lib.queueDueFiles(prisma, now), 0, "running again queues nothing new");
    const files = await prisma.exportFile.findMany({ where: { scheduleId: schedule.id }, orderBy: { periodStart: "asc" } });
    assert.deepEqual(files.map((file) => iso(file.periodStart)), ["2026-12-17T00:00:00.000Z", "2026-12-18T00:00:00.000Z"]);
    assert.equal(iso((await prisma.exportSchedule.findUnique({ where: { id: schedule.id } })).nextRunAt), "2026-12-20T01:00:00.000Z");
    // A plan without schedules pauses them: time moves on, nothing is made.
    assert.equal(await prisma.exportFile.count({ where: { scheduleId: freeSchedule.id } }), 0);
    assert.equal(iso((await prisma.exportSchedule.findUnique({ where: { id: freeSchedule.id } })).nextRunAt), "2026-12-20T01:00:00.000Z");

    for (const file of files) assert.equal((await lib.buildFile(prisma, file, now)).ok, true);
    const ready = await prisma.exportFile.findMany({ where: { scheduleId: schedule.id }, orderBy: { periodStart: "asc" } });
    assert.deepEqual(ready.map((file) => [file.status, file.rowCount]), [["ready", 1], ["ready", 2]]);
    assert.ok(!Buffer.from(ready[1].content).toString("latin1").includes("Yesterday"), "stored files are encrypted");
    const csv = lib.fileCsv(ready[1], now);
    assert.match(csv, /Yesterday too/);
    assert.doesNotMatch(csv, /Long ago|Two days ago/);
    assert.equal(iso(ready[0].expiresAt), iso(new Date(now.getTime() + 30 * day)), "Pro keeps files 30 days");
    assert.equal(notices.length, 2);
    assert.equal(notices[0].discordUserId, `discord_${pro}`);

    // A schedule deleted while its file is being built takes the file with it; the build ends quietly instead of
    // throwing out of the run.
    const doomed = await prisma.exportSchedule.create({
      data: { sellerId: pro, kind: "sales", frequency: "daily", timezone: "UTC", nextRunAt: new Date(today), createdById: pro },
    });
    const orphan = await prisma.exportFile.create({
      data: { sellerId: pro, scheduleId: doomed.id, kind: "sales", periodStart: new Date(today - day), periodEnd: new Date(today), status: "pending", nextAttemptAt: now },
    });
    const racing = new Proxy(prisma, {
      get: (target, prop) => {
        if (prop !== "exportFile") return typeof target[prop] === "function" ? target[prop].bind(target) : target[prop];
        return new Proxy(target.exportFile, {
          get: (files, name) => (name === "updateMany"
            ? async (args) => { await prisma.exportSchedule.delete({ where: { id: doomed.id } }).catch(() => {}); return files.updateMany(args); }
            : typeof files[name] === "function" ? files[name].bind(files) : files[name]),
        });
      },
    });
    assert.equal((await lib.buildFile(racing, { ...orphan, attempts: 0 }, now)).ok, false);
    assert.equal(await prisma.exportFile.count({ where: { id: orphan.id } }), 0);

    // Expired files cannot be downloaded and are removed by the clean-up.
    assert.equal(lib.fileCsv(ready[0], new Date(now.getTime() + 31 * day)), null);
    await lib.pruneExports(prisma, new Date(now.getTime() + 31 * day));
    assert.equal(await prisma.exportFile.count({ where: { scheduleId: schedule.id } }), 0);
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: [pro, free] } } }).catch(() => {});
    await prisma.$disconnect();
  }
});
