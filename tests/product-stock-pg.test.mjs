import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QP_TEST_DATABASE_URL;
const skip = !url ? "set QP_TEST_DATABASE_URL to a local scratch database with every quickpay migration applied" : false;
const pure = { Intl, Math, JSON, URL };
const plain = (value) => JSON.parse(JSON.stringify(value));

async function connect() {
  assert.ok(isLocalDatabase(new URL(url)), "QP_TEST_DATABASE_URL must point at a local database");
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 12 }) });
}

const left = async (prisma, stock, id) => stock.stockLeft(await prisma.checkoutButton.findUnique({ where: { id }, select: { stockLimit: true, stockTaken: true } }));

async function seller(prisma, tag, plan = "BASIC") {
  const id = `user_ps${tag}`;
  await prisma.user.create({ data: { id, email: `${id}@test.invalid`, name: "Seller", accountType: plan } });
  const website = await prisma.website.create({ data: { ownerId: id, domain: `https://${tag}.example` }, select: { id: true } });
  return { id, websiteId: website.id };
}

test("against Postgres, many concurrent checkouts for the last units never hold more than the stock", { skip }, async () => {
  const prisma = await connect();
  const stock = await loadModule("src/lib/product-stock.js", {}, pure);
  const tag = randomBytes(5).toString("hex");
  try {
    const { websiteId } = await seller(prisma, tag);
    const button = await prisma.checkoutButton.create({ data: { websiteId, name: "Last three", price: 10, stockLimit: 3 }, select: { id: true } });
    const results = await Promise.all(Array.from({ length: 25 }, () => stock.holdStock(prisma, button.id, 1)));
    const held = results.filter((result) => result.hold);
    assert.equal(held.length, 3, "exactly the three units left are held");
    assert.ok(results.filter((result) => !result.hold).every((result) => result.soldOut === true));
    assert.equal(await left(prisma, stock, button.id), 0);
    assert.equal(await prisma.buttonStockHold.count({ where: { buttonId: button.id, status: "held" } }), 3);

    // Orders for two at a time: two of them fit in five units, and the last unit stays free for a single buyer.
    const pairs = await prisma.checkoutButton.create({ data: { websiteId, name: "Pairs", price: 10, stockLimit: 5 }, select: { id: true } });
    const pairResults = await Promise.all(Array.from({ length: 12 }, () => stock.holdStock(prisma, pairs.id, 2)));
    assert.equal(pairResults.filter((result) => result.hold).length, 2);
    assert.equal(await left(prisma, stock, pairs.id), 1);
    const singles = await Promise.all(Array.from({ length: 6 }, () => stock.holdStock(prisma, pairs.id, 1)));
    assert.equal(singles.filter((result) => result.hold).length, 1);

    // A seller raising the stock while checkouts race is counted in order: never more than the new number.
    await prisma.checkoutButton.update({ where: { id: button.id }, data: { stockLimit: 6 } });
    const restocked = await Promise.all(Array.from({ length: 10 }, () => stock.holdStock(prisma, button.id, 1)));
    assert.equal(restocked.filter((result) => result.hold).length, 3);

    const unlimited = await prisma.checkoutButton.create({ data: { websiteId, name: "Unlimited", price: 10 }, select: { id: true } });
    assert.deepEqual(plain(await stock.holdStock(prisma, unlimited.id, 5)), { hold: null }, "unlimited products hold nothing");
  } finally {
    await prisma.website.deleteMany({ where: { ownerId: `user_ps${tag}` } }).catch(() => {});
    await prisma.$disconnect();
  }
});

test("against Postgres, a hold is sold once when paid, released when the checkout ends and stops counting when stale", { skip }, async () => {
  const prisma = await connect();
  const stock = await loadModule("src/lib/product-stock.js", {}, pure);
  const tag = randomBytes(5).toString("hex");
  try {
    const { websiteId } = await seller(prisma, tag);
    const button = await prisma.checkoutButton.create({ data: { websiteId, name: "Poster", price: 10, stockLimit: 4 }, select: { id: true } });
    const remaining = () => left(prisma, stock, button.id);

    const paid = await stock.holdStock(prisma, button.id, 2);
    await stock.attachStockHold(prisma, paid.hold, `cs_test_paid_${tag}`);
    assert.equal(await stock.markStockSold(prisma, `cs_test_paid_${tag}`), 1);
    assert.equal(await stock.markStockSold(prisma, `cs_test_paid_${tag}`), 0, "a replayed event changes nothing");
    assert.equal(await stock.releaseStockHold(prisma, `cs_test_paid_${tag}`), 0, "a sold hold is never given back");
    assert.equal(await remaining(), 2);

    const expired = await stock.holdStock(prisma, button.id, 1);
    await stock.attachStockHold(prisma, expired.hold, `cs_test_expired_${tag}`);
    assert.equal(await remaining(), 1);
    assert.equal(await stock.releaseStockHold(prisma, `cs_test_expired_${tag}`), 1);
    assert.equal(await stock.releaseStockHold(prisma, `cs_test_expired_${tag}`), 0, "a repeated event gives nothing back twice");
    assert.equal(await remaining(), 2, "an expired checkout gives its unit back");

    // A delayed payment keeps its unit held past the usual expiry.
    const delayed = await stock.holdStock(prisma, button.id, 1);
    await stock.attachStockHold(prisma, delayed.hold, `cs_test_delayed_${tag}`);
    const later = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    await stock.extendStockHold(prisma, `cs_test_delayed_${tag}`, later);
    assert.equal(await stock.sweepStockHolds(prisma, new Date(Date.now() + 2 * 60 * 60 * 1000)), 0, "the extended hold outlives the usual expiry");
    assert.equal(await remaining(), 1);

    // A hold whose webhook never came is released by the sweep once it expires, and its unit comes back.
    const stale = await stock.holdStock(prisma, button.id, 1);
    assert.equal(await remaining(), 0);
    await prisma.buttonStockHold.update({ where: { id: stale.hold }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal(await stock.sweepStockHolds(prisma), 1);
    assert.equal(await stock.sweepStockHolds(prisma), 0);
    assert.equal(await remaining(), 1, "only the delayed hold and the sale count");
    assert.equal((await prisma.buttonStockHold.findUnique({ where: { id: stale.hold } })).status, "released");
    assert.equal((await prisma.buttonStockHold.findUnique({ where: { id: delayed.hold } })).status, "held", "the extended hold is kept");

    // A payment that finished after its hold went stale is still a sale, and takes its unit again.
    assert.equal(await stock.markStockSold(prisma, (await prisma.buttonStockHold.findUnique({ where: { id: stale.hold } })).sessionId), 1);
    assert.equal((await prisma.buttonStockHold.findUnique({ where: { id: stale.hold } })).status, "sold");
    assert.equal(await remaining(), 0);

    // A stale hold on this product is released before the next checkout counts, without waiting for the sweep.
    await prisma.buttonStockHold.update({ where: { id: delayed.hold }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const next = await stock.holdStock(prisma, button.id, 1);
    assert.ok(next.hold, "the stale unit was free again");
    assert.equal((await prisma.buttonStockHold.findUnique({ where: { id: delayed.hold } })).status, "released");

    assert.equal((await stock.holdStock(prisma, button.id, 1)).soldOut, true, "2 sold, 1 late sale, 1 held: nothing left");
    await stock.dropStockHold(prisma, next.hold);
    assert.equal(await prisma.buttonStockHold.findUnique({ where: { id: next.hold } }), null);
    assert.equal(await remaining(), 1, "a checkout Stripe never created gives its unit back");
    assert.deepEqual(JSON.parse(JSON.stringify(await stock.stockByButton(prisma, [button.id]))), { [button.id]: { sold: 3, held: 0 } });

    const performance = await loadModule("src/lib/product-performance.js", { "@prisma/client": await import("@prisma/client") }, pure);
    const sellerId = `user_ps${tag}`;
    await prisma.sale.create({ data: { sellerId, source: "WEBSITE", websiteId, buttonId: button.id, itemName: "Poster", amount: 20, currency: "EUR", quantity: 2 } });
    await prisma.sale.create({ data: { sellerId, source: "WEBSITE", websiteId, buttonId: button.id, itemName: "Poster", amount: 10, currency: "EUR", refundedAt: new Date(), refundedAmount: 10 } });
    const numbers = await performance.productPerformance(prisma, { sellerId, websiteId, buttonIds: [button.id], days: 30 });
    assert.equal(numbers[button.id].sales, 2);
    assert.equal(numbers[button.id].units, 3);
    assert.deepEqual(plain(numbers[button.id].gross), [{ currency: "EUR", amount: 30 }]);
    assert.equal(numbers[button.id].refunds, 1);
    assert.deepEqual(plain(numbers[button.id].refunded), [{ currency: "EUR", amount: 10 }]);
    const daily = await performance.dailyPerformance(prisma, { sellerId, buttonId: button.id, days: 30 });
    assert.equal(daily.length, 1);
    assert.equal(daily[0].sales, 2);
    assert.equal(daily[0].units, 3);
    assert.equal(daily[0].amount, 30);
  } finally {
    await prisma.sale.deleteMany({ where: { sellerId: `user_ps${tag}` } }).catch(() => {});
    await prisma.website.deleteMany({ where: { ownerId: `user_ps${tag}` } }).catch(() => {});
    await prisma.$disconnect();
  }
});

test("against Postgres, concurrent creates for the last active-product slot let exactly one through", { skip }, async () => {
  const prisma = await connect();
  const slots = await loadModule("src/lib/product-slots.js", {}, pure);
  const tag = randomBytes(5).toString("hex");
  try {
    const { id: sellerId, websiteId } = await seller(prisma, tag);
    await prisma.checkoutButton.createMany({ data: Array.from({ length: 24 }, (_, index) => ({ websiteId, name: `Item ${index}`, price: 5 })) });
    await prisma.checkoutButton.create({ data: { websiteId, name: "Paused", price: 5, active: false } });
    const attempts = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        slots.withActiveSlots(prisma, sellerId, 1, (tx) => tx.checkoutButton.create({ data: { websiteId, name: `Race ${index}`, price: 5 }, select: { id: true } }))
      )
    );
    assert.equal(attempts.filter((result) => result.value).length, 1);
    const refused = attempts.find((result) => result.refused);
    assert.equal(refused.refused.status, 403);
    assert.equal((await refused.refused.json()).upgrade.name, "Pro");
    assert.equal(await prisma.checkoutButton.count({ where: { websiteId, active: true } }), 25);
    assert.equal(await prisma.checkoutButton.count({ where: { websiteId, active: false } }), 1, "nothing was switched off");
  } finally {
    await prisma.website.deleteMany({ where: { ownerId: `user_ps${tag}` } }).catch(() => {});
    await prisma.$disconnect();
  }
});
