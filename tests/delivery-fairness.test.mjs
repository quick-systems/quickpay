import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule, workspaceFromSession } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const codes = { OUT_OF_CODES: "OUT", CODE_PENDING: "PENDING", LIMIT_EXCEEDED: "LIMIT" };
const minutesAgo = (now, minutes) => new Date(now.getTime() - minutes * 60_000);

function guildSale(overrides) {
  return {
    source: "GUILD",
    discordUserId: "u1",
    grantRoleId: "r1",
    delivered: false,
    refundedAt: null,
    deliveryAttempts: 0,
    deliveryError: null,
    deliveryCode: null,
    nextAttemptAt: null,
    disputeId: null,
    roleGranted: true,
    roleRemovedAt: null,
    ...overrides,
  };
}

async function deliveriesFor(prisma) {
  return loadModule("src/lib/deliveries.js", { "@/lib/prisma": { prisma }, "@/lib/product-codes": codes });
}

test("hundreds of revocations skipped behind one renewing order do not hide other guilds' revocations", async () => {
  const now = new Date();
  const sale = [];
  for (let i = 0; i < 600; i += 1) {
    sale.push(guildSale({ id: `stuck_${String(i).padStart(4, "0")}`, guildId: "attacker", roleExpiresAt: minutesAgo(now, 5000 - i), refundedAt: minutesAgo(now, 6000) }));
  }
  sale.push(guildSale({ id: "renewal", guildId: "attacker", createdAt: now }));
  sale.push(guildSale({ id: "victim_due", guildId: "victim", discordUserId: "u2", grantRoleId: "r9", roleExpiresAt: minutesAgo(now, 5), delivered: true }));
  const { prisma } = memoryPrisma({ sale });
  const { dueRevocations } = await deliveriesFor(prisma);
  assert.deepEqual([...(await dueRevocations(now)).map((row) => row.id)], ["victim_due"]);
});

test("many distinct renewing stacks are excluded in the query instead of eating the scan budget", async () => {
  const now = new Date();
  const sale = [];
  for (let i = 0; i < 700; i += 1) {
    sale.push(guildSale({ id: `stuck_${String(i).padStart(4, "0")}`, guildId: "attacker", discordUserId: `alt_${i}`, roleExpiresAt: minutesAgo(now, 5000 - i), refundedAt: minutesAgo(now, 6000) }));
    sale.push(guildSale({ id: `renew_${String(i).padStart(4, "0")}`, guildId: "attacker", discordUserId: `alt_${i}`, createdAt: now }));
  }
  sale.push(guildSale({ id: "victim_due", guildId: "victim", discordUserId: "u2", grantRoleId: "r9", roleExpiresAt: minutesAgo(now, 5), delivered: true }));
  const { prisma, calls } = memoryPrisma({ sale });
  const { dueRevocations } = await deliveriesFor(prisma);
  assert.deepEqual([...(await dueRevocations(now)).map((row) => row.id)], ["victim_due"]);
  assert.ok(calls.filter((call) => call.op === "findFirst").length < 10);
});

async function redeliverRoute(sale) {
  const { prisma, tables } = memoryPrisma({ sale, guildProduct: [{ id: "p", useCodes: true }], guild: [{ id: "g", ownerId: "seller" }] });
  const counts = new Map();
  const deliveries = await deliveriesFor(prisma);
  const route = await loadModule("src/app/api/sales/[id]/redeliver/route.js", {
    "@/lib/session": { getSession: async () => ({ user: { id: "seller" } }) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: "seller" } }) }),
    "@/lib/prisma": { prisma },
    "@/lib/api": { ok: (data) => Response.json(data), fail: (message, status = 400) => Response.json({ message }, { status }) },
    "@/lib/product-codes": { claimCodeForSale: async () => null, OUT_OF_CODES: codes.OUT_OF_CODES },
    "@/lib/deliveries": deliveries,
    "@/lib/guilds": { assertGuildManager: async () => false },
    "@/lib/rate-limit": {
      rateLimit: async (key, { limit }) => {
        counts.set(key, (counts.get(key) ?? 0) + 1);
        return { ok: counts.get(key) <= limit };
      },
    },
  });
  const call = () => route.POST(new Request("https://quickpay.example", { method: "POST" }), { params: Promise.resolve({ id: "s1" }) });
  return { call, tables, counts };
}

test("resending a delivered order from an empty code pool does not bank a hidden hold", async () => {
  const { call, tables } = await redeliverRoute([guildSale({ id: "s1", guildId: "g", sellerId: "seller", productId: "p", delivered: true, grantRoleId: null })]);
  const response = await call();
  assert.equal(response.status, 409);
  assert.equal(tables.sale[0].deliveryError, null);
  assert.equal(tables.sale[0].delivered, true);
});

test("redelivery of one order is capped per day as well as per ten minutes", async () => {
  const { call, counts } = await redeliverRoute([guildSale({ id: "s1", guildId: "g", sellerId: "seller", delivered: true, grantRoleId: null, deliveryMessage: "hi" })]);
  const statuses = [];
  for (let i = 0; i < 3; i += 1) statuses.push((await call()).status);
  assert.deepEqual(statuses, [200, 200, 200]);
  counts.set("redeliver:sale:s1", 0);
  for (let i = 0; i < 4; i += 1) statuses.push((await call()).status);
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 200, 429]);
});

async function botRoute(prisma) {
  const deliveries = await deliveriesFor(prisma);
  return loadModule("src/app/api/bot/deliveries/route.js", {
    "@/lib/jobs": { kickJobs: () => false },
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": { checkBotSecret: () => true },
    "@/lib/deliveries": deliveries,
    "@/lib/notices": { dueNotices: async () => [] },
    "@/lib/roles": await loadModule("src/lib/roles.js", {}),
  });
}

test("one guild's released backlog cannot fill the delivery scan and starve another guild", async () => {
  const now = new Date();
  const sale = [];
  for (let i = 0; i < 400; i += 1) {
    sale.push(guildSale({ id: `bank_${String(i).padStart(4, "0")}`, guildId: "attacker", grantRoleId: null, deliveryCode: `code_${i}`, createdAt: new Date("2025-01-01T00:00:00Z") }));
  }
  sale.push(guildSale({ id: "victim_paid", guildId: "victim", discordUserId: "u2", grantRoleId: null, deliveryMessage: "thanks", createdAt: now }));
  const { prisma } = memoryPrisma({ sale });
  const { GET } = await botRoute(prisma);
  const body = await (await GET(new Request("https://quickpay.example/api/bot/deliveries"))).json();
  const ids = body.deliveries.map((row) => row.sale_id);
  assert.ok(ids.includes("victim_paid"));
  assert.equal(ids.filter((id) => id.startsWith("bank_")).length, 10);
});

test("several busy guilds each get a fair share and quiet guilds are still reached", async () => {
  const now = new Date();
  const sale = [];
  for (const guild of ["a", "b", "c"]) {
    for (let i = 0; i < 150; i += 1) {
      sale.push(guildSale({ id: `${guild}_${String(i).padStart(4, "0")}`, guildId: guild, grantRoleId: null, deliveryMessage: "x", createdAt: new Date(`2025-0${guild === "a" ? 1 : guild === "b" ? 2 : 3}-01T00:00:00Z`) }));
    }
  }
  for (let g = 0; g < 4; g += 1) sale.push(guildSale({ id: `quiet_${g}`, guildId: `quiet_${g}`, grantRoleId: null, deliveryMessage: "x", createdAt: now }));
  const { prisma } = memoryPrisma({ sale });
  const { GET } = await botRoute(prisma);
  const body = await (await GET(new Request("https://quickpay.example/api/bot/deliveries"))).json();
  const perGuild = {};
  for (const row of body.deliveries) perGuild[row.guild_id] = (perGuild[row.guild_id] ?? 0) + 1;
  assert.deepEqual(perGuild, { a: 10, b: 10, c: 10, quiet_0: 1, quiet_1: 1, quiet_2: 1, quiet_3: 1 });
});

test("uploading codes releases only orders that were never delivered, so resends stay under the redeliver quota", async () => {
  const now = new Date();
  const productCode = [
    { id: "c1", productId: "p", code: "AAA", saleId: null, reservedUntil: null, reservedBy: null, createdAt: minutesAgo(now, 1) },
    { id: "c2", productId: "p", code: "BBB", saleId: null, reservedUntil: null, reservedBy: null, createdAt: minutesAgo(now, 1) },
  ];
  const { prisma, tables } = memoryPrisma({ sale: [], productCode });
  const productCodes = await loadModule("src/lib/product-codes.js", { "@/lib/prisma": { prisma } });
  tables.sale.push(
    guildSale({ id: "old_delivered", guildId: "g", productId: "p", delivered: true, deliveryError: productCodes.OUT_OF_CODES, createdAt: minutesAgo(now, 9000) }),
    guildSale({ id: "waiting", guildId: "g", productId: "p", deliveryError: productCodes.OUT_OF_CODES, createdAt: minutesAgo(now, 10) }),
  );
  assert.equal(await productCodes.fulfilWaitingSales("p"), 1);
  const byId = Object.fromEntries(tables.sale.map((row) => [row.id, row]));
  assert.equal(byId.waiting.delivered, false);
  assert.ok(byId.waiting.deliveryCode);
  assert.ok(byId.waiting.nextAttemptAt instanceof Date);
  assert.equal(byId.old_delivered.delivered, true);
  assert.equal(byId.old_delivered.deliveryCode, null);
});

test("stacks skipped as renewing leave the head of the revocation queue, so a second poll reaches the victim", async () => {
  const now = new Date();
  const sale = [];
  for (let i = 0; i < 1000; i += 1) {
    sale.push(guildSale({ id: `aaa_filler_${String(i).padStart(4, "0")}`, guildId: "attacker", discordUserId: `filler_${i}`, createdAt: now }));
  }
  for (let stack = 0; stack < 10; stack += 1) {
    for (let i = 0; i < 50; i += 1) {
      sale.push(guildSale({ id: `due_${stack}_${String(i).padStart(2, "0")}`, guildId: "attacker", discordUserId: `stack_${stack}`, delivered: true, roleExpiresAt: minutesAgo(now, 9000 - stack * 50 - i) }));
    }
    sale.push(guildSale({ id: `zzz_renew_${stack}`, guildId: "attacker", discordUserId: `stack_${stack}`, createdAt: now }));
  }
  sale.push(guildSale({ id: "victim_due", guildId: "victim", discordUserId: "u2", grantRoleId: "r9", roleExpiresAt: minutesAgo(now, 5), delivered: true }));
  const { prisma, tables } = memoryPrisma({ sale });
  const deliveries = await deliveriesFor(prisma);
  await deliveries.dueRevocations(now);
  const pushed = tables.sale.filter((row) => row.id.startsWith("due_"));
  assert.ok(pushed.every((row) => row.roleExpiresAt.getTime() === now.getTime() + deliveries.RENEWING_RECHECK_MS));
  assert.ok(pushed.every((row) => row.roleRemovedAt === null));
  assert.deepEqual([...(await deliveries.dueRevocations(now)).map((row) => row.id)], ["victim_due"]);
});

test("orders parked on a role hold or left retrying for days do not count as renewals that keep an expired role", async () => {
  const now = new Date();
  const sale = [];
  for (let i = 0; i < 1000; i += 1) {
    sale.push(guildSale({ id: `aaa_hold_${String(i).padStart(4, "0")}`, guildId: "attacker", discordUserId: `holder_${i}`, deliveryError: i % 2 ? "The bot's role sits below this product's role. Move the quickpay role above it, then it is retried." : "Waiting for the server's roles to sync before the role is handed out.", createdAt: now }));
  }
  sale.push(guildSale({ id: "held_due", guildId: "attacker", discordUserId: "held", delivered: true, roleExpiresAt: minutesAgo(now, 60) }));
  sale.push(guildSale({ id: "held_renewal", guildId: "attacker", discordUserId: "held", deliveryError: "The bot's role sits below this product's role. Move the quickpay role above it, then it is retried.", createdAt: now }));
  sale.push(guildSale({ id: "stale_due", guildId: "attacker", discordUserId: "stale", delivered: true, roleExpiresAt: minutesAgo(now, 30) }));
  sale.push(guildSale({ id: "stale_renewal", guildId: "attacker", discordUserId: "stale", deliveryError: "bot offline", nextAttemptAt: minutesAgo(now, -10), createdAt: minutesAgo(now, 3 * 24 * 60) }));
  sale.push(guildSale({ id: "fresh_due", guildId: "attacker", discordUserId: "fresh", delivered: true, roleExpiresAt: minutesAgo(now, 20) }));
  sale.push(guildSale({ id: "fresh_renewal", guildId: "attacker", discordUserId: "fresh", createdAt: minutesAgo(now, 2) }));
  sale.push(guildSale({ id: "victim_due", guildId: "victim", discordUserId: "u2", grantRoleId: "r9", roleExpiresAt: minutesAgo(now, 5), delivered: true }));
  const { prisma } = memoryPrisma({ sale });
  const { dueRevocations } = await deliveriesFor(prisma);
  assert.deepEqual([...(await dueRevocations(now)).map((row) => row.id)], ["held_due", "stale_due", "victim_due"]);
});

test("re-queuing a granted timed role after it turned unsafe keeps the row due, so the role is still removed at its paid expiry", async () => {
  const now = new Date();
  const expires = new Date(now.getTime() + 60 * 60_000);
  const sale = [
    guildSale({ id: "granted", guildId: "g", deliveryMessage: "hi", deliveredAt: minutesAgo(now, 600), roleGranted: true, roleDurationDays: 30, roleExpiresAt: expires, createdAt: minutesAgo(now, 700) }),
    guildSale({ id: "fresh", guildId: "g", discordUserId: "u9", deliveryMessage: "hi", roleGranted: null, roleDurationDays: 30, roleExpiresAt: null, createdAt: minutesAgo(now, 1) }),
  ];
  const roles = [{ id: "r1", position: 1, managed: false, permissions: String(1n << 3n) }];
  const { prisma, tables } = memoryPrisma({ sale, guild: [{ id: "g", roles, botRolePosition: 10 }] });
  const { GET } = await botRoute(prisma);
  const body = await (await GET(new Request("https://quickpay.example/api/bot/deliveries"))).json();
  const byId = Object.fromEntries(body.deliveries.map((row) => [row.sale_id, row]));
  assert.equal(byId.granted.grant_role_id, null);
  assert.equal(byId.fresh.grant_role_id, null);
  const rows = Object.fromEntries(tables.sale.map((row) => [row.id, row]));
  assert.equal(rows.granted.roleRemovedAt, null);
  assert.equal(rows.granted.roleGranted, true);
  assert.ok(rows.fresh.roleRemovedAt instanceof Date);
  assert.equal(rows.fresh.roleGranted, false);
  rows.granted.delivered = true;
  const deliveries = await deliveriesFor(prisma);
  const later = new Date(expires.getTime() + 60_000);
  assert.deepEqual([...(await deliveries.dueRevocations(later)).map((row) => row.id)], ["granted"]);
});

// A server whose deliveries keep failing in a way the bot reports as transient (or that the bot skips without an
// answer) must not hold the delivery queue: those failures do not use up attempts, so the queue cannot rely on the
// attempt count to move them back.
async function starvationWorld({ guilds = 5, perGuild = 40, victim = {} } = {}) {
  const { memoryPrisma: makePrisma } = await import("./memory-prisma.mjs");
  const start = Date.parse("2026-06-01T00:00:00Z");
  const clock = { now: start };
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(clock.now);
      else super(...args);
    }
    static now() {
      return clock.now;
    }
  }
  const row = (overrides) => ({
    source: "GUILD", discordUserId: "buyer", grantRoleId: null, deliveryMessage: "thanks", delivered: false, refundedAt: null,
    deliveryAttempts: 0, deliveryError: null, deliveryCode: null, nextAttemptAt: null, disputeId: null, roleGranted: null,
    roleRemovedAt: null, createdAt: new RealDate(start - 60_000), ...overrides,
  });
  const sale = [];
  for (let g = 0; g < guilds; g += 1) {
    for (let i = 0; i < perGuild; i += 1) sale.push(row({ id: `atk_${g}_${i}`, guildId: `atk_${g}` }));
  }
  if (victim) sale.push(row({ id: "victim", guildId: "victim_guild", discordUserId: "victim_buyer", ...victim }));
  const { prisma, tables } = makePrisma({ sale });
  const globals = { Date: FakeDate };
  const codes = { OUT_OF_CODES: "OUT", CODE_PENDING: "PENDING", LIMIT_EXCEEDED: "LIMIT" };
  const deliveries = await loadModule("src/lib/deliveries.js", { "@/lib/prisma": { prisma }, "@/lib/product-codes": codes }, globals);
  const poll = await loadModule("src/app/api/bot/deliveries/route.js", {
    "@/lib/jobs": { kickJobs: () => false },
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": { checkBotSecret: () => true },
    "@/lib/deliveries": deliveries,
    "@/lib/notices": { dueNotices: async () => [] },
    "@/lib/roles": await loadModule("src/lib/roles.js", {}, globals),
  }, globals);
  const failed = await loadModule("src/app/api/bot/deliveries/failed/route.js", {
    "@/lib/prisma": { prisma }, "@/lib/bot-auth": { checkBotSecret: () => true }, "@/lib/deliveries": deliveries,
  }, globals);
  return {
    clock,
    tables,
    deliveries,
    sale: (id) => tables.sale.find((r) => r.id === id),
    poll: async () => (await (await poll.GET(new Request("https://quickpay.example/api/bot/deliveries"))).json()).deliveries.map((d) => d.sale_id),
    fail: (id, transient) => failed.POST(new Request("https://quickpay.example/api/bot/deliveries/failed", {
      method: "POST",
      body: JSON.stringify({ sale_id: id, reason: "simulated Discord error", transient }),
    })),
  };
}

test("orders that fail transiently in five servers cannot keep another server's retry out of the bot's polls", async () => {
  for (const botAnswers of [true, false]) {
    const w = await starvationWorld({ victim: { deliveryAttempts: 1, deliveryError: "The buyer is not in the server.", nextAttemptAt: null } });
    // The victim's order failed once for a real reason and is due again a minute from now.
    w.sale("victim").nextAttemptAt = new Date(w.clock.now + 60_000);
    let victimAt = null;
    for (let p = 1; p <= 40 && victimAt === null; p += 1) {
      const ids = await w.poll();
      if (ids.includes("victim")) victimAt = p;
      if (botAnswers) for (const id of ids) if (id !== "victim") await w.fail(id, true);
      w.clock.now += 15_000;
    }
    assert.ok(victimAt !== null && victimAt <= 10, `victim returned at poll ${victimAt} (bot answers: ${botAnswers})`);
    assert.ok(w.tables.sale.filter((r) => r.id.startsWith("atk_")).every((r) => r.deliveryAttempts === 0), "transient failures use no attempts");
  }
});

test("a delivery handed to the bot is leased: not handed out again until it answers or the lease ends", async () => {
  const w = await starvationWorld({ guilds: 1, perGuild: 1, victim: null });
  assert.deepEqual(await w.poll(), ["atk_0_0"]);
  assert.ok(w.sale("atk_0_0").nextAttemptAt.getTime() >= w.clock.now + w.deliveries.DELIVERY_LEASE_MS - 1);
  w.clock.now += w.deliveries.DELIVERY_LEASE_MS - 1_000;
  assert.deepEqual(await w.poll(), [], "still leased");
  w.clock.now += 2_000;
  assert.deepEqual(await w.poll(), ["atk_0_0"], "a bot that never answered gets the order back once the lease ends");

  await w.fail("atk_0_0", false);
  assert.equal(w.sale("atk_0_0").deliveryAttempts, 1, "a real failure uses an attempt");
  assert.equal(w.sale("atk_0_0").nextAttemptAt.getTime(), w.clock.now + 2 * 60_000);
});

test("a transient failure retries in about a minute however old the order is, and uses no attempt", async () => {
  const w = await starvationWorld({ guilds: 1, perGuild: 1, victim: null });
  await w.fail("atk_0_0", true);
  assert.equal(w.sale("atk_0_0").nextAttemptAt.getTime(), w.clock.now + 60_000);
  assert.equal(w.sale("atk_0_0").deliveryAttempts, 0);
  assert.equal(w.sale("atk_0_0").deliveryError, null, "a transient failure is not shown to the seller as the order's error");

  // An old order put back in the queue (sent again, released by new codes or a won dispute) is not held back for its age.
  w.clock.now += 3 * 60 * 60_000;
  await w.fail("atk_0_0", true);
  assert.equal(w.sale("atk_0_0").nextAttemptAt.getTime(), w.clock.now + 60_000);
  assert.equal(w.sale("atk_0_0").deliveryAttempts, 0);
});
