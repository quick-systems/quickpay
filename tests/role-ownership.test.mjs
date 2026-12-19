import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const CODES = { OUT_OF_CODES: "OUT", CODE_PENDING: "PENDING", LIMIT_EXCEEDED: "LIMIT" };
const DAY = 24 * 60 * 60 * 1000;
const ago = (ms) => new Date(Date.now() - ms);

const base = (id, extra = {}) => ({
  id,
  source: "GUILD",
  guildId: "guild_1",
  discordUserId: "200000000000000001",
  grantRoleId: "role_1",
  itemName: "VIP",
  delivered: false,
  deliveredAt: null,
  roleDurationDays: null,
  roleExpiresAt: null,
  roleRemovedAt: null,
  roleGranted: true,
  refundedAt: null,
  deliveryCode: null,
  deliveryError: null,
  deliveryMessage: null,
  deliveryAttempts: 0,
  nextAttemptAt: null,
  payLinkId: null,
  disputeId: null,
  disputeClosedAt: null,
  disputeOutcome: null,
  createdAt: ago(60_000),
  ...extra,
});

async function world(sales) {
  const db = memoryPrisma({
    sale: sales,
    payLink: [],
    userNotice: [],
    guild: [{ id: "guild_1", roles: [{ id: "role_1", position: 1, managed: false, permissions: "0" }], botRolePosition: 10 }],
  });
  const { prisma } = db;
  const botAuth = { checkBotSecret: () => true };
  const deliveries = await loadModule("src/lib/deliveries.js", { "@/lib/prisma": { prisma }, "@/lib/product-codes": CODES });
  const notices = await loadModule("src/lib/notices.js", { "@/lib/prisma": { prisma } });
  const complete = await loadModule("src/app/api/bot/deliveries/complete/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": botAuth,
    "@/lib/deliveries": deliveries,
  });
  const queue = await loadModule("src/app/api/bot/deliveries/route.js", {
    "@/lib/jobs": { kickJobs: () => false },
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": botAuth,
    "@/lib/deliveries": deliveries,
    "@/lib/notices": notices,
    "@/lib/roles": await loadModule("src/lib/roles.js", {}),
  });
  const deliver = async (saleId, body = {}) =>
    (await complete.POST(new Request("https://quickpay.example", { method: "POST", body: JSON.stringify({ sale_id: saleId, ...body }) }))).json();
  const poll = async () => (await queue.GET(new Request("https://quickpay.example"))).json();
  const sale = (id) => db.tables.sale.find((row) => row.id === id);
  return { deliver, poll, sale };
}

test("a role still on the buyer from an ended but not yet removed quickpay sale is not counted as held before", async () => {
  const w = await world([
    base("sale_a", { delivered: true, deliveredAt: ago(DAY), roleDurationDays: 1, roleExpiresAt: ago(1000) }),
    base("sale_b"),
  ]);
  await w.deliver("sale_b", { role_already_held: true });
  assert.equal(w.sale("sale_b").roleGranted, true);

  const { revocations } = await w.poll();
  assert.deepEqual(revocations, []);
  assert.ok(w.sale("sale_a").roleRemovedAt instanceof Date);
  assert.equal(w.sale("sale_b").roleRemovedAt, null);
});

test("a role still on the buyer from a refunded quickpay sale awaiting removal is not counted as held before", async () => {
  const w = await world([
    base("sale_a", { delivered: true, deliveredAt: ago(DAY), refundedAt: ago(500), roleExpiresAt: ago(500) }),
    base("sale_b"),
  ]);
  await w.deliver("sale_b", { role_already_held: true });
  assert.equal(w.sale("sale_b").roleGranted, true);
  assert.deepEqual((await w.poll()).revocations, []);
});

test("a role held before any quickpay grant stays the buyer's own", async () => {
  const w = await world([
    base("sale_old", { delivered: true, deliveredAt: ago(DAY), roleGranted: true, roleRemovedAt: ago(DAY / 2), roleExpiresAt: ago(DAY / 2) }),
    base("sale_b", { roleDurationDays: 1 }),
  ]);
  await w.deliver("sale_b", { role_already_held: true });
  assert.equal(w.sale("sale_b").roleGranted, false);
  w.sale("sale_b").roleExpiresAt = ago(1000);
  assert.deepEqual((await w.poll()).revocations, []);
  assert.ok(w.sale("sale_b").roleRemovedAt instanceof Date);
});

test("a redelivered sale reuses the stored grant and tells the bot about it", async () => {
  const w = await world([base("sale_c", { delivered: true, deliveredAt: ago(DAY), roleGranted: true })]);
  w.sale("sale_c").delivered = false;
  const [listed] = (await w.poll()).deliveries;
  assert.equal(listed.sale_id, "sale_c");
  assert.equal(listed.role_granted, true);

  await w.deliver("sale_c", { role_already_held: true });
  assert.equal(w.sale("sale_c").roleGranted, true);
  assert.equal(w.sale("sale_c").delivered, true);

  const fresh = await world([base("sale_new")]);
  assert.equal((await fresh.poll()).deliveries[0].role_granted, null);
});

test("a redelivered sale whose role the bot had to add again becomes a quickpay grant", async () => {
  const w = await world([base("sale_c", { deliveredAt: ago(DAY), roleGranted: false })]);
  assert.equal((await w.poll()).deliveries[0].role_granted, false);
  await w.deliver("sale_c", { role_already_held: false });
  assert.equal(w.sale("sale_c").roleGranted, true);
});

test("a refunded reply schedules removal of a role the bot just added", async () => {
  const w = await world([base("sale_r", { refundedAt: ago(1000) })]);
  const reply = await w.deliver("sale_r", { role_already_held: false });
  assert.equal(reply.refunded, true);
  assert.equal(w.sale("sale_r").delivered, true);
  assert.equal(w.sale("sale_r").roleGranted, true);
  const { revocations } = await w.poll();
  assert.equal(revocations.length, 1);
  assert.equal(revocations[0].sale_id, "sale_r");
  assert.equal(revocations[0].refunded, true);
  assert.equal(revocations[0].delivered, true);

  const held = await world([base("sale_h", { refundedAt: ago(1000) })]);
  assert.equal((await held.deliver("sale_h", { role_already_held: true })).refunded, true);
  assert.equal(held.sale("sale_h").roleGranted, false);
  assert.deepEqual((await held.poll()).revocations, []);
});

