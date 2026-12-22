import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";

import { loadModule } from "./helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QP_TEST_DATABASE_URL;
const skip = !url ? "set QP_TEST_DATABASE_URL to a local scratch database" : false;

const pure = { Intl, Math, JSON, URL };
const filtersLib = await loadModule("src/lib/customer-filters.js", {}, pure);
const customers = await loadModule("src/lib/customers.js", { "@/lib/customer-filters": filtersLib }, { ...pure, console });
const filters = (params = {}) => filtersLib.readCustomerFilters(params);
const DAY = 86_400_000;

let prisma;
const tag = randomBytes(5).toString("hex");
const A = `user_ca${tag}`;
const B = `user_cb${tag}`;
const ann = `ann${tag}@example.com`;
const bob = `bob${tag}@x.io`;
const d1 = `1${tag.replace(/\D/g, "1").padEnd(17, "1")}`.slice(0, 18);
const d2 = `2${tag.replace(/\D/g, "2").padEnd(17, "2")}`.slice(0, 18);
const at = (days) => new Date(Date.UTC(2026, 10, 1) + days * DAY);

before(async () => {
  if (skip) return;
  assert.ok(isLocalDatabase(new URL(url)), "QP_TEST_DATABASE_URL must point at a local database");
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 4 }) });
  await prisma.user.create({ data: { id: A, email: `${A}@test.invalid`, name: "Seller A", accountType: "PRO" } });
  await prisma.user.create({ data: { id: B, email: `${B}@test.invalid`, name: "Seller B" } });
  const sale = (id, data) => prisma.sale.create({ data: { id: `sale_${id}${tag}`, sellerId: A, itemName: "Item", source: "WEBSITE", paymentIntentId: `pi_${id}${tag}`, ...data } });
  // Ann buys on the website twice (one in EUR, refunded in full), then once on Discord with the same email, which
  // links her email to her Discord id, then again on Discord without an email (partly refunded, open dispute).
  await sale("s1", { customerEmail: ` ${ann.toUpperCase()} `, amount: 100, currency: "PLN", createdAt: at(0) });
  await sale("s2", { customerEmail: ann, amount: 20, currency: "EUR", refundedAt: at(2), refundedAmount: 20, createdAt: at(1) });
  await sale("s3", { source: "GUILD", customerEmail: ann, discordUserId: d1, amount: 50, currency: "PLN", refundedAmount: 10, createdAt: at(3), itemName: "VIP" });
  await sale("s4", { source: "GUILD", discordUserId: d1, amount: 30, currency: "PLN", disputeId: `dp_${tag}`, disputedAt: at(5), createdAt: at(4) });
  await sale("s5", { customerEmail: bob, amount: 15, currency: "USD", createdAt: at(10) });
  // Someone else with a role that does not expire and a live subscription.
  await sale("s6", { source: "GUILD", discordUserId: d2, amount: 40, currency: "PLN", grantRoleId: "400000000000000001", delivered: true, createdAt: at(6) });
  // No buyer details at all: no customer.
  await sale("s7", { amount: 5, currency: "PLN", createdAt: at(7) });
  await prisma.tip.create({ data: { sellerId: A, saleId: `sale_s1${tag}`, name: "Ann", message: "Love it" } });
  await prisma.roleSubscription.create({
    data: { sellerId: A, guildId: "500000000000000001", stripeAccountId: "acct_x", stripeSubscriptionId: `sub_${tag}`, discordUserId: d2, productName: "Monthly", grantRoleId: "400000000000000002", interval: "month", amount: 9, currency: "PLN", status: "active" },
  });
  await prisma.roleSubscription.create({
    data: { sellerId: A, guildId: "500000000000000001", stripeAccountId: "acct_x", stripeSubscriptionId: `sub_old${tag}`, discordUserId: d1, customerEmail: ann, productName: "Monthly", grantRoleId: "400000000000000002", interval: "month", amount: 9, currency: "PLN", status: "canceled" },
  });
  // Seller B has the same buyer email: it must never show up in A's customers.
  await prisma.sale.create({ data: { id: `sale_b1${tag}`, sellerId: B, itemName: "Other", source: "WEBSITE", customerEmail: ann, amount: 999, currency: "PLN", paymentIntentId: `pi_b1${tag}` } });
  await prisma.customerNote.create({ data: { sellerId: A, customerKey: `e:${ann}`, body: "Written while she was only an email", authorId: A } });
  await prisma.customerNote.create({ data: { sellerId: B, customerKey: `e:${ann}`, body: "Seller B's own note", authorId: B } });
});

after(async () => {
  if (skip) return;
  try {
    await prisma.customerNote.deleteMany({ where: { sellerId: { in: [A, B] } } });
    await prisma.roleSubscription.deleteMany({ where: { sellerId: A } });
    // Users are never deleted (account deletion anonymizes them instead); the database is a scratch one.
    await prisma.sale.deleteMany({ where: { sellerId: { in: [A, B] } } });
  } finally {
    await prisma.$disconnect();
  }
});

const plain = (value) => JSON.parse(JSON.stringify(value));
const byKey = (rows) => Object.fromEntries(rows.map((row) => [row.key, row]));
const spend = (row) => Object.fromEntries(row.spend.map((line) => [line.currency, line.amount]));

test("customers are aggregated in Postgres: email and Discord id linked, refunds netted per currency, other sellers left out", { skip }, async () => {
  const { rows, total } = await customers.customerRows(prisma, A, filters(), { limit: 50 });
  assert.equal(total, 3);
  const found = byKey(rows);
  assert.deepEqual(Object.keys(found).sort(), [`d:${d1}`, `d:${d2}`, `e:${bob}`].sort());
  const annRow = found[`d:${d1}`];
  assert.equal(annRow.orders, 4, "the email-only website sales joined the Discord customer");
  assert.equal(annRow.email, ann, "emails are normalized");
  assert.equal(annRow.discordUserId, d1);
  assert.deepEqual(spend(annRow), { PLN: 170, EUR: 0 }, "100 + (50 - 10) + 30 PLN; the EUR sale was refunded in full");
  assert.deepEqual(Object.fromEntries(annRow.refunded.map((line) => [line.currency, line.amount])), { EUR: 20, PLN: 10 });
  assert.equal(annRow.refunds, 2);
  assert.equal(annRow.disputes, 1);
  assert.equal(annRow.firstAt.toISOString(), at(0).toISOString());
  assert.equal(annRow.lastAt.toISOString(), at(4).toISOString());
  assert.equal(found[`d:${d2}`].activeSubscriptions, 1);
  assert.equal(annRow.activeSubscriptions, 0, "a canceled subscription is not active");
  assert.deepEqual(spend(found[`e:${bob}`]), { USD: 15 });
  assert.match(annRow.id, /^[0-9a-f]{24}$/);
  assert.ok(!annRow.id.includes(ann));

  // Seller B sees only their own buyer, with only their own sale.
  const other = await customers.customerRows(prisma, B, filters(), { limit: 50 });
  assert.equal(other.total, 1);
  assert.equal(other.rows[0].orders, 1);
  assert.deepEqual(spend(other.rows[0]), { PLN: 999 });
  assert.notEqual(other.rows[0].id, annRow.id, "the same email is a different customer id for nobody else");
});

test("search, filters, sorting and pagination run in the query", { skip }, async () => {
  const keys = async (params, options = { limit: 50 }) => (await customers.customerRows(prisma, A, filters(params), options)).rows.map((row) => row.key);
  assert.deepEqual(await keys({ refunded: "1" }), [`d:${d1}`]);
  assert.deepEqual(await keys({ subscribed: "1" }), [`d:${d2}`]);
  assert.deepEqual(await keys({ min: "100", currency: "PLN" }), [`d:${d1}`]);
  assert.deepEqual(await keys({ min: "10", currency: "USD" }), [`e:${bob}`]);
  assert.deepEqual(await keys({ q: "BOB" }), [`e:${bob}`]);
  assert.deepEqual(await keys({ q: "vip" }), [`d:${d1}`], "item names are searched too");
  assert.deepEqual(await keys({ q: ann }), [`d:${d1}`], "any email of the customer matches");
  assert.deepEqual(await keys({ q: "100%_" }), [], "LIKE wildcards are plain text");
  assert.deepEqual(await keys({ from: "2026-11-06", to: "2026-11-08" }), [`d:${d2}`], "the range is on the last purchase");
  assert.deepEqual(await keys({}), [`e:${bob}`, `d:${d2}`, `d:${d1}`], "newest last purchase first");
  assert.deepEqual(await keys({ sort: "orders" }), [`d:${d1}`, `e:${bob}`, `d:${d2}`], "ties fall back to the newest last purchase");
  assert.deepEqual(await keys({ sort: "spend", currency: "PLN" }), [`d:${d1}`, `d:${d2}`, `e:${bob}`]);
  const page = await customers.listCustomers(prisma, A, filters({ page: "2" }), 2);
  assert.equal(page.total, 3);
  assert.equal(page.pages, 2);
  assert.deepEqual(page.rows.map((row) => row.key), [`d:${d1}`]);
  const past = await customers.listCustomers(prisma, A, filters({ page: "9" }), 2);
  assert.equal(past.page, 2, "a page past the end shows the last one");
});

test("a customer is found only by their seller, the data export lists what is held, and erasing anonymizes it", { skip }, async () => {
  const { rows } = await customers.customerRows(prisma, A, filters(), { limit: 50 });
  const annId = byKey(rows)[`d:${d1}`].id;
  const d2Id = byKey(rows)[`d:${d2}`].id;
  assert.equal(await customers.findCustomer(prisma, B, annId), null, "another seller cannot open A's customer");
  assert.equal(await customers.findCustomer(prisma, A, "not-an-id"), null);
  const annCustomer = await customers.findCustomer(prisma, A, annId);
  assert.equal(annCustomer.key, `d:${d1}`);
  assert.deepEqual(plain(annCustomer.saleIds), ["s4", "s3", "s2", "s1"].map((id) => `sale_${id}${tag}`));
  assert.deepEqual(plain(annCustomer.emails), [ann]);
  assert.deepEqual(plain(annCustomer.discordIds), [d1]);
  const totals = await customers.customerRows(prisma, A, filters(), { limit: 1, onlyId: annId });
  assert.equal(totals.total, 1);
  assert.equal(totals.rows[0].orders, 4);

  const data = await customers.customerDataExport(prisma, A, annCustomer, new Date("2026-12-22T00:00:00Z"));
  assert.deepEqual(plain(data.identifiers), { emails: [ann], discordUserIds: [d1] });
  assert.equal(data.purchases.length, 4);
  assert.equal(data.purchases.find((p) => p.id === `sale_s1${tag}`).supporterMessage, "Love it");
  assert.equal(data.subscriptions.length, 1);
  assert.equal(data.subscriptions[0].status, "canceled");
  assert.deepEqual(plain(data.notes).map((note) => note.text), ["Written while she was only an email"], "the note under her old email key is hers, seller B's is not");
  assert.ok(!JSON.stringify(data).includes("999"), "nothing from seller B");

  // Refused while something still needs her identifiers.
  assert.deepEqual(plain(await customers.eraseBlockers(prisma, A, annCustomer)), ["dispute"]);
  const d2Customer = await customers.findCustomer(prisma, A, d2Id);
  assert.deepEqual(plain(await customers.eraseBlockers(prisma, A, d2Customer)), ["role", "subscription"]);

  await prisma.sale.update({ where: { id: `sale_s4${tag}` }, data: { disputeClosedAt: at(30), disputeOutcome: "won" } });
  assert.deepEqual(plain(await customers.eraseBlockers(prisma, A, annCustomer)), []);
  const erased = await customers.eraseCustomer(prisma, A, annCustomer);
  assert.deepEqual(plain(erased), { sales: 4, tips: 1, subscriptions: 1, deliveries: 0, notes: 1 });

  const after = await prisma.sale.findMany({ where: { id: { in: annCustomer.saleIds } }, orderBy: { createdAt: "asc" } });
  for (const sale of after) {
    assert.equal(sale.customerEmail, null);
    assert.equal(sale.discordUserId, null);
    assert.ok(sale.paymentIntentId, "payment ids stay for refunds and disputes");
  }
  assert.deepEqual(after.map((sale) => Number(sale.amount)), [100, 20, 50, 30], "amounts stay for accounting");
  assert.equal(after[1].refundedAt.toISOString(), at(2).toISOString());
  assert.equal(after[3].disputeId, `dp_${tag}`);
  const tip = await prisma.tip.findUnique({ where: { saleId: `sale_s1${tag}` } });
  assert.equal(tip.name, null);
  assert.equal(tip.message, null);
  const oldSub = await prisma.roleSubscription.findUnique({ where: { stripeSubscriptionId: `sub_old${tag}` } });
  assert.equal(oldSub.customerEmail, null);
  assert.equal(oldSub.discordUserId, "");
  assert.equal(await prisma.customerNote.count({ where: { sellerId: A } }), 0);
  assert.equal(await prisma.customerNote.count({ where: { sellerId: B } }), 1, "seller B's note about the same email stays");
  const bSale = await prisma.sale.findUnique({ where: { id: `sale_b1${tag}` } });
  assert.equal(bSale.customerEmail, ann, "seller B's records are untouched");
  const live = await prisma.roleSubscription.findUnique({ where: { stripeSubscriptionId: `sub_${tag}` } });
  assert.equal(live.discordUserId, d2, "another customer's subscription is untouched");

  const left = await customers.customerRows(prisma, A, filters(), { limit: 50 });
  assert.deepEqual(left.rows.map((row) => row.key).sort(), [`d:${d2}`, `e:${bob}`].sort(), "the erased customer is gone from the list");
});

test("deleting an account removes its notes and segments, and unnames it on notes it wrote for others", { skip }, async () => {
  const D = `user_cd${tag}`;
  const M = `user_cm${tag}`;
  await prisma.user.create({ data: { id: D, email: `${D}@test.invalid`, name: "Seller D", accountType: "PRO" } });
  await prisma.user.create({ data: { id: M, email: `${M}@test.invalid`, name: "Member M" } });
  await prisma.customerNote.create({ data: { sellerId: D, customerKey: "e:x@y.z", body: "By the member", authorId: M } });
  await prisma.customerNote.create({ data: { sellerId: M, customerKey: "e:x@y.z", body: "M's own", authorId: M } });
  await prisma.customerSegment.create({ data: { sellerId: D, name: "Big", filters: { min: "100" }, createdById: M } });
  await assert.rejects(prisma.customerNote.create({ data: { sellerId: D, customerKey: "e:x@y.z", body: "x".repeat(2001) } }), "the database refuses an over-long note too");

  await prisma.user.update({ where: { id: M }, data: { deletedAt: new Date() } });
  assert.equal(await prisma.customerNote.count({ where: { sellerId: M } }), 0);
  const kept = await prisma.customerNote.findFirst({ where: { sellerId: D } });
  assert.equal(kept.body, "By the member");
  assert.equal(kept.authorId, null);
  assert.equal((await prisma.customerSegment.findFirst({ where: { sellerId: D } })).createdById, null);

  await prisma.user.update({ where: { id: D }, data: { deletedAt: new Date() } });
  assert.equal(await prisma.customerNote.count({ where: { sellerId: D } }), 0);
  assert.equal(await prisma.customerSegment.count({ where: { sellerId: D } }), 0);
});
