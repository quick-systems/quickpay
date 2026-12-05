import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database" : false;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("against Postgres, a dispute that holds the sale lock while the bot confirms makes completion answer held", { skip }, async () => {
  assert.ok(isLocalDatabase(new URL(url)), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 4 }) });

  const tag = randomBytes(6).toString("hex");
  const sellerId = `user_h${tag}`;
  const guildId = `8${Date.now()}`.slice(0, 18);
  const buyer = `3${tag.replace(/\D/g, "3").padEnd(17, "3")}`.slice(0, 18);
  const saleIds = [`sale_h${tag}a`, `sale_h${tag}b`];

  try {
    await prisma.user.create({ data: { id: sellerId, email: `${sellerId}@test.invalid`, name: "Seller" } });
    await prisma.guild.create({ data: { id: guildId, name: "Hold Server", botAdded: true, ownerId: sellerId } });
    for (const id of saleIds) {
      await prisma.sale.create({
        data: {
          id, sellerId, source: "GUILD", guildId, itemName: "VIP", amount: 25, discordUserId: buyer,
          grantRoleId: "400000000000000001", deliveryCode: "PG-CODE",
        },
      });
    }

    const deliveries = await loadModule("src/lib/deliveries.js", {
      "@/lib/prisma": { prisma },
      "@/lib/product-codes": { OUT_OF_CODES: "OUT", CODE_PENDING: "PENDING", LIMIT_EXCEEDED: "LIMIT" },
    });
    const complete = await loadModule("src/app/api/bot/deliveries/complete/route.js", {
      "@/lib/prisma": { prisma },
      "@/lib/bot-auth": { checkBotSecret: () => true },
      "@/lib/deliveries": deliveries,
    });
    const confirm = (saleId) =>
      complete.POST(new Request("https://quickpay.test", { method: "POST", body: JSON.stringify({ sale_id: saleId, role_already_held: false }) }));

    let locked;
    const ready = new Promise((resolve) => {
      locked = resolve;
    });
    const dispute = prisma.$transaction(async (tx) => {
      await deliveries.lockSale(tx, saleIds[0]);
      locked();
      await pause(400);
      await tx.sale.update({ where: { id: saleIds[0] }, data: { disputeId: `dp_${tag}`, disputedAt: new Date() } });
    });
    await ready;
    const response = await confirm(saleIds[0]);
    await dispute;
    const body = await response.json();
    assert.equal(response.status, 409);
    assert.equal(body.held, true);
    assert.equal(body.reason, "disputed");
    const held = await prisma.sale.findUnique({ where: { id: saleIds[0] }, select: { delivered: true, deliveredAt: true } });
    assert.deepEqual(held, { delivered: false, deliveredAt: null });

    const control = await confirm(saleIds[1]);
    assert.equal(control.status, 200);
    assert.equal((await control.json()).held, undefined);

    const closedAt = new Date(Date.now() - 1000);
    await prisma.sale.update({
      where: { id: saleIds[0] },
      data: { disputeClosedAt: closedAt, disputeOutcome: "lost", roleExpiresAt: closedAt },
    });
    await prisma.sale.update({ where: { id: saleIds[1] }, data: { roleExpiresAt: closedAt, roleRemovedAt: closedAt } });
    const due = await deliveries.dueRevocations(new Date(), 500);
    const mine = Array.from(due, (sale) => [sale.id, sale.delivered, sale.disputeOutcome]).filter(([id]) => saleIds.includes(id));
    assert.deepEqual(mine, [[saleIds[0], false, "lost"]]);
  } finally {
    await prisma.sale.deleteMany({ where: { id: { in: saleIds } } });
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.$transaction(async (tx) => {
      const [{ guarded }] = await tx.$queryRaw`SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'users_block_delete' AND tgrelid = '"quicksystems"."users"'::regclass) AS "guarded"`;
      if (guarded) await tx.$executeRawUnsafe('ALTER TABLE "quicksystems"."users" DISABLE TRIGGER "users_block_delete"');
      await tx.user.deleteMany({ where: { id: sellerId } });
      if (guarded) await tx.$executeRawUnsafe('ALTER TABLE "quicksystems"."users" ENABLE TRIGGER "users_block_delete"');
    });
    await prisma.$disconnect();
  }
});
