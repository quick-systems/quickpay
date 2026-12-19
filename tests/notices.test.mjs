import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const CODES = { OUT_OF_CODES: "OUT", CODE_PENDING: "PENDING", LIMIT_EXCEEDED: "LIMIT" };
const NOTICE_DEFAULTS = { sentAt: null, attempts: 0, nextAttemptAt: null };

async function world(rows = [], { authorised = true } = {}) {
  const db = memoryPrisma({ userNotice: rows.map((row) => ({ ...NOTICE_DEFAULTS, ...row })), sale: [], payLink: [] });
  const { prisma } = db;
  const botAuth = { checkBotSecret: () => authorised };
  const notices = await loadModule("src/lib/notices.js", { "@/lib/prisma": { prisma } });
  const deliveries = await loadModule("src/lib/deliveries.js", { "@/lib/prisma": { prisma }, "@/lib/product-codes": CODES });
  const queue = await loadModule("src/app/api/bot/deliveries/route.js", {
    "@/lib/jobs": { kickJobs: () => false },
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": botAuth,
    "@/lib/deliveries": deliveries,
    "@/lib/notices": notices,
    "@/lib/roles": await loadModule("src/lib/roles.js", {}),
  });
  const complete = await loadModule("src/app/api/bot/notices/complete/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": botAuth,
    "@/lib/notices": notices,
  });
  const poll = async () => (await queue.GET(new Request("https://quickpay.example"))).json();
  const ack = async (body, raw) => {
    const response = await complete.POST(new Request("https://quickpay.example", { method: "POST", body: raw ?? JSON.stringify(body) }));
    return { status: response.status, body: await response.json() };
  };
  const row = (id) => db.tables.userNotice.find((notice) => notice.id === id);
  return { db, poll, ack, row };
}

const minutes = (n) => new Date(Date.now() + n * 60_000);

test("the bot poll lists at most 20 unsent notices that are due, oldest first", async () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({
    id: `ntc_${String(i).padStart(2, "0")}`,
    discordUserId: "100000000000000001",
    kind: "payouts_moved",
    title: "Payouts moved",
    body: `Body ${i}`,
    createdAt: new Date(Date.UTC(2026, 10, 1, 0, i)),
  }));
  rows[0].sentAt = new Date();
  rows[1].nextAttemptAt = minutes(10);
  rows[2].nextAttemptAt = minutes(-1);
  rows[3].attempts = 10;
  const w = await world(rows);
  const { notices } = await w.poll();
  assert.equal(notices.length, 20);
  assert.deepEqual(notices[0], {
    id: "ntc_02",
    discord_user_id: "100000000000000001",
    kind: "payouts_moved",
    title: "Payouts moved",
    body: "Body 2",
  });
  const ids = notices.map((notice) => notice.id);
  for (const skipped of ["ntc_00", "ntc_01", "ntc_03"]) assert.equal(ids.includes(skipped), false, skipped);
});

test("acknowledging a notice is idempotent and stops it being listed", async () => {
  const w = await world([{ id: "ntc_1", discordUserId: "1", kind: "k", title: "t", body: "b", createdAt: new Date() }]);
  const first = await w.ack({ notice_id: "ntc_1" });
  assert.deepEqual([first.status, first.body.sent], [200, true]);
  const sentAt = w.row("ntc_1").sentAt;
  assert.ok(sentAt instanceof Date);
  const again = await w.ack({ notice_id: "ntc_1" });
  assert.equal(again.status, 200);
  assert.equal(w.row("ntc_1").sentAt, sentAt);
  const late = await w.ack({ notice_id: "ntc_1", failed: "DMs closed" });
  assert.equal(late.status, 200);
  assert.equal(w.row("ntc_1").attempts, 0);
  assert.deepEqual((await w.poll()).notices, []);
});

test("a failed notice backs off with a growing delay and is listed again once due", async () => {
  const w = await world([{ id: "ntc_1", discordUserId: "1", kind: "k", title: "t", body: "b", createdAt: new Date() }]);
  const before = Date.now();
  assert.equal((await w.ack({ notice_id: "ntc_1", failed: "The user does not accept DMs from the bot." })).body.retry, true);
  const first = w.row("ntc_1").nextAttemptAt.getTime() - before;
  assert.equal(w.row("ntc_1").attempts, 1);
  assert.equal(w.row("ntc_1").sentAt, null);
  assert.ok(first >= 60_000 && first < 70_000, String(first));
  assert.deepEqual((await w.poll()).notices, []);

  await w.ack({ notice_id: "ntc_1", failed: true });
  const second = w.row("ntc_1").nextAttemptAt.getTime() - before;
  assert.equal(w.row("ntc_1").attempts, 2);
  assert.ok(second >= 120_000, String(second));

  w.row("ntc_1").nextAttemptAt = minutes(-1);
  assert.deepEqual((await w.poll()).notices.map((notice) => notice.id), ["ntc_1"]);
});

test("the notice ack checks the bot secret and the types it is given", async () => {
  const locked = await world([{ id: "ntc_1", discordUserId: "1", kind: "k", title: "t", body: "b", createdAt: new Date() }], { authorised: false });
  assert.equal((await locked.ack({ notice_id: "ntc_1" })).status, 401);
  assert.equal(locked.row("ntc_1").sentAt, null);

  const w = await world([{ id: "ntc_1", discordUserId: "1", kind: "k", title: "t", body: "b", createdAt: new Date() }]);
  for (const body of [{}, { notice_id: 5 }, { notice_id: ["ntc_1"] }, { notice_id: { equals: "ntc_1" } }, { notice_id: "x".repeat(65) }]) {
    assert.equal((await w.ack(body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await w.ack(null, "not json")).status, 400);
  assert.equal((await w.ack({ notice_id: "ntc_1", failed: { reason: "x" } })).status, 400);
  assert.equal((await w.ack({ notice_id: "ntc_1", failed: 1 })).status, 400);
  assert.equal((await w.ack({ notice_id: "ntc_missing" })).status, 404);
  assert.equal(w.row("ntc_1").sentAt, null);
  assert.equal(w.row("ntc_1").attempts, 0);
});

test("one recipient's backlog cannot starve other recipients' notices", async () => {
  const flood = Array.from({ length: 250 }, (_, i) => ({
    id: `ntc_flood_${String(i).padStart(3, "0")}`,
    discordUserId: "100000000000000009",
    kind: "payouts_offered",
    title: "Payout handover waiting",
    body: `Offer ${i}`,
    createdAt: new Date(Date.UTC(2026, 10, 1, 0, 0, i)),
  }));
  const victim = {
    id: "ntc_victim",
    discordUserId: "100000000000000001",
    kind: "payouts_moved",
    title: "Payouts moved",
    body: "Moved",
    createdAt: new Date(Date.UTC(2026, 10, 2)),
  };
  const w = await world([...flood, victim]);
  const { notices } = await w.poll();
  assert.equal(notices.length, 20);
  assert.ok(notices.some((notice) => notice.id === "ntc_victim"));
  assert.equal(notices[0].id, "ntc_flood_000");
});

test("an identical notice that is still waiting is not queued twice", async () => {
  const { memoryPrisma } = await import("./memory-prisma.mjs");
  const db = memoryPrisma({ userNotice: [] }, {}, { userNotice: { sentAt: null, attempts: 0, nextAttemptAt: null } });
  const notices = await loadModule("src/lib/notices.js", { "@/lib/prisma": { prisma: db.prisma } });
  const notice = { discordUserId: "100000000000000001", kind: "payouts_offered", title: "Payout handover waiting", body: "Offer" };
  await notices.enqueueNotices(db.prisma, [notice, notice]);
  await notices.enqueueNotices(db.prisma, [notice]);
  assert.equal(db.tables.userNotice.length, 1);
  db.tables.userNotice[0].sentAt = new Date();
  await notices.enqueueNotices(db.prisma, [notice]);
  assert.equal(db.tables.userNotice.length, 2);
});
