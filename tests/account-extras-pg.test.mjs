import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";

import pg from "pg";

import { isLocalDatabase } from "../src/lib/database-config.mjs";
import { deletionWarnings, exportExtras, extraDeletionBlockers } from "../src/lib/account-extras.js";

const url = process.env.QP_TEST_DATABASE_URL;
const skip = !url ? "set QP_TEST_DATABASE_URL to a local scratch database with every quickpay migration applied" : false;
const tag = randomBytes(4).toString("hex");
const id = (prefix) => `${prefix}_${tag}`;
const BUYER_EMAIL = `buyer-${tag}@secret.test`;
const SELLER = id("user_seller");
const BUYER = id("user_buyer");
const AFFILIATE = id("user_aff");
const BUYER_DISCORD = `81${tag.replace(/\D/g, "7").padEnd(8, "7")}00000001`.slice(0, 18);
const GUILD = `91${tag.replace(/\D/g, "3").padEnd(8, "3")}00000001`.slice(0, 18);

let pool;

before(async () => {
  if (skip) return;
  assert.ok(isLocalDatabase(new URL(url)), "QP_TEST_DATABASE_URL must point at a local database");
  pool = new pg.Pool({ connectionString: url, max: 2 });
});

after(async () => {
  await pool?.end();
});

// The same tagged template call Prisma's $queryRaw takes, run on one pg connection inside a rolled back transaction.
const raw = (client) => ({
  $queryRaw: async (strings, ...values) => {
    const text = strings.reduce((sql, part, index) => sql + part + (index < values.length ? `$${index + 1}` : ""), "");
    return (await client.query(text, values)).rows;
  },
});

async function seeded(work) {
  const client = await pool.connect();
  const q = (sql, params = []) => client.query(sql, params);
  try {
    await q("BEGIN");
    for (const [user, email] of [[SELLER, `seller-${tag}@example.test`], [BUYER, `b-${tag}@example.test`], [AFFILIATE, `aff-${tag}@example.test`]]) {
      await q(`INSERT INTO quicksystems.users (id, email, "updatedAt") VALUES ($1, $2, now())`, [user, email]);
    }
    await q(`INSERT INTO quicksystems.accounts (id, "userId", type, provider, "providerAccountId") VALUES ($1, $2, 'oauth', 'discord', $3)`, [id("acc_b"), BUYER, BUYER_DISCORD]);
    await q(`INSERT INTO quicksystems.guilds (id, "ownerId", name, "botAdded", "updatedAt") VALUES ($1, $2, 'Kotki', true, now())`, [GUILD, SELLER]);
    await q(`INSERT INTO quicksystems.role_subscription_products (id, "guildId", name, "monthlyPrice", currency, "grantRoleId") VALUES ($1, $2, 'VIP', 9.99, 'EUR', '123456')`, [id("rsp"), GUILD]);
    const subscription = `INSERT INTO quicksystems.role_subscriptions
      (id, "productId", "guildId", "sellerId", "stripeAccountId", "stripeSubscriptionId", "stripeCustomerId", "discordUserId", "customerEmail", "productName", "grantRoleId", interval, amount, currency, status)
      VALUES ($1, $2, $3, $4, 'acct_x', $5, 'cus_x', $6, $7, 'VIP', '123456', 'month', 9.99, 'EUR', $8)`;
    await q(subscription, [id("rsub_live"), id("rsp"), GUILD, SELLER, id("sub_live"), BUYER_DISCORD, BUYER_EMAIL, "past_due"]);
    await q(subscription, [id("rsub_done"), id("rsp"), GUILD, SELLER, id("sub_done"), BUYER_DISCORD, BUYER_EMAIL, "canceled"]);

    await q(`INSERT INTO quicksystems.websites (id, "ownerId", domain, "updatedAt", "linkOnly") VALUES ($1, $2, $3, now(), true)`, [id("web"), SELLER, `${tag}.example.test`]);
    await q(`INSERT INTO quicksystems.checkout_buttons (id, "websiteId", name, price, "updatedAt", "pageEnabled", "pageSlug", description) VALUES ($1, $2, 'Book', 20, now(), true, $3, 'A page')`, [id("btn"), id("web"), `page-${tag}`]);
    await q(`INSERT INTO quicksystems.discount_codes (id, "websiteId", code, "percentOff") VALUES ($1, $2, 'SAVE10', 10)`, [id("code"), id("web")]);
    await q(`INSERT INTO quicksystems.sales (id, "sellerId", source, "websiteId", "itemName", amount, "customerEmail") VALUES ($1, $2, 'WEBSITE', $3, 'Book', 20, $4)`, [id("sale"), SELLER, id("web"), BUYER_EMAIL]);
    await q(`INSERT INTO quicksystems.discount_redemptions (id, "discountCodeId", "sessionId", status, "expiresAt", "saleId") VALUES ($1, $2, $3, 'used', now(), $4)`, [id("dred"), id("code"), id("cs"), id("sale")]);
    await q(`INSERT INTO quicksystems.affiliates (id, "sellerId", name, email, code, "commissionPercent", "updatedAt") VALUES ($1, $2, 'Ala', $3, 'ALA', 10, now())`, [id("aff"), SELLER, `aff-${tag}@example.test`]);
    await q(`INSERT INTO quicksystems.affiliate_referrals (id, "affiliateId", "sellerId", "saleId", source, "commissionPercent", currency, "amountMinor") VALUES ($1, $2, $3, $4, 'link', 10, 'PLN', 200)`, [id("aref"), id("aff"), SELLER, id("sale")]);
    await q(`INSERT INTO quicksystems.affiliate_payouts (id, "affiliateId", "sellerId", currency, "amountMinor", note) VALUES ($1, $2, $3, 'PLN', 200, 'Paid by transfer')`, [id("apay"), id("aff"), SELLER]);
    await q(`UPDATE quicksystems.checkout_buttons SET "tipSettings" = '{"min": 5}'::jsonb WHERE id = $1`, [id("btn")]);
    await q(`INSERT INTO quicksystems.sales (id, "sellerId", source, "guildId", "itemName", amount, "discordUserId", "customerEmail") VALUES ($1, $2, 'GUILD', $3, 'Tip jar', 15, $4, $5)`, [id("tipsale"), SELLER, GUILD, BUYER_DISCORD, BUYER_EMAIL]);
    await q(`INSERT INTO quicksystems.tips (id, "sellerId", "saleId", name, message) VALUES ($1, $2, $3, 'Kot', 'Go go go')`, [id("tip"), SELLER, id("tipsale")]);
    await q(`INSERT INTO quicksystems.goals (id, "ownerId", title, "targetAmount", currency, "overlayToken") VALUES ($1, $2, 'New mic', 500, 'PLN', $3)`, [id("goal"), SELLER, `overlay-secret-${tag}`]);
    await q(`INSERT INTO quicksystems.tip_settings ("userId", "alertToken", "announceWebhookUrl") VALUES ($1, $2, 'https://discord.com/api/webhooks/1/secret')`, [SELLER, `alert-secret-${tag}`]);
    return await work(raw(client), q);
  } finally {
    await q("ROLLBACK");
    client.release();
  }
}

test("a seller with members still paying is blocked, and a buyer is only warned", { skip }, async () => {
  await seeded(async (db) => {
    assert.deepEqual(await extraDeletionBlockers(db, SELLER), [
      { code: "role_subscriptions", count: 1, items: [{ id: GUILD, name: "Kotki", count: 1 }] },
    ]);
    assert.deepEqual(await extraDeletionBlockers(db, BUYER), []);
    assert.deepEqual(await deletionWarnings(db, BUYER), [{ code: "buyer_subscriptions", count: 1 }]);
    assert.deepEqual(await deletionWarnings(db, SELLER), []);
  });
});

test("the export gives sellers their plans, subscribers, codes and affiliates, and buyers and affiliates only their side", { skip }, async () => {
  await seeded(async (db, q) => {
    const seller = await exportExtras(db, SELLER);
    assert.deepEqual(seller.roleSubscriptionPlans.map((row) => row.id), [id("rsp")]);
    assert.deepEqual(seller.roleSubscriptionsSold.map((row) => [row.id, row.customerEmail]).sort(), [[id("rsub_done"), BUYER_EMAIL], [id("rsub_live"), BUYER_EMAIL]]);
    assert.deepEqual(seller.roleSubscriptions, []);
    assert.equal(seller.websiteDiscountCodes.length, 1);
    assert.equal(seller.websiteDiscountCodes[0].code, "SAVE10");
    assert.deepEqual(seller.websiteDiscountCodes[0].redemptions.map((row) => [row.status, row.saleId]), [["used", id("sale")]]);
    assert.equal(seller.affiliates.length, 1);
    assert.equal(seller.affiliates[0].referrals[0].saleId, id("sale"));
    assert.equal(seller.affiliates[0].payouts[0].note, "Paid by transfer");
    assert.deepEqual(seller.affiliateOf, []);

    const buyer = await exportExtras(db, BUYER);
    assert.equal(buyer.roleSubscriptions.length, 2);
    assert.deepEqual(Object.keys(buyer.roleSubscriptions[0]).sort(), [
      "amount", "canceledAt", "cancelAtPeriodEnd", "createdAt", "currency", "currentPeriodEnd", "endedAt", "guildId", "id", "interval", "product", "status",
    ].sort());
    assert.deepEqual([buyer.roleSubscriptionsSold, buyer.affiliates, buyer.websiteDiscountCodes, buyer.roleSubscriptionPlans], [[], [], [], []]);
    assert.ok(!JSON.stringify(buyer).includes(BUYER_EMAIL));

    const affiliate = await exportExtras(db, AFFILIATE);
    assert.equal(affiliate.affiliateOf.length, 1, "matched by the email the seller entered");
    assert.equal(affiliate.affiliateOf[0].code, "ALA");
    assert.deepEqual(affiliate.affiliateOf[0].referrals.map((row) => [row.amountMinor, row.source]), [[200, "link"]]);
    assert.equal("saleId" in affiliate.affiliateOf[0].referrals[0], false);
    assert.equal(affiliate.affiliateOf[0].payouts[0].amountMinor, 200);
    const text = JSON.stringify(affiliate);
    assert.ok(!text.includes(BUYER_EMAIL) && !text.includes(id("sale")) && !text.includes(SELLER), "no buyer or seller data in the affiliate view");

    await q(`UPDATE quicksystems.affiliates SET email = NULL, "userId" = $1 WHERE id = $2`, [AFFILIATE, id("aff")]);
    assert.equal((await exportExtras(db, AFFILIATE)).affiliateOf.length, 1, "matched by the linked account");

    assert.deepEqual(seller.goals.map((goal) => [goal.title, goal.targetAmount]), [["New mic", 500]]);
    assert.deepEqual(seller.tipSettings.announcesToDiscord, true);
    assert.deepEqual(seller.tipsReceived.map((tip) => [tip.name, tip.message, tip.saleId]), [["Kot", "Go go go", id("tipsale")]]);
    const sellerText = JSON.stringify(seller);
    assert.ok(!sellerText.includes("overlay-secret") && !sellerText.includes("alert-secret") && !sellerText.includes("webhooks/1/secret"), "no overlay or alert secrets");

    const given = (await exportExtras(db, BUYER)).tipsGiven;
    assert.deepEqual(given.map((tip) => [tip.name, tip.message, tip.amount, tip.itemName]), [["Kot", "Go go go", 15, "Tip jar"]]);
    assert.equal("saleId" in given[0] || "sellerId" in given[0], false);
    assert.deepEqual((await exportExtras(db, AFFILIATE)).tipsGiven, []);

    const [{ data }] = (await q(`SELECT quicksystems.account_data_export($1) AS data`, [SELLER])).rows;
    const button = data.websites[0].buttons[0];
    assert.deepEqual([data.websites[0].linkOnly, button.pageEnabled, button.pageSlug, button.description], [true, true, `page-${tag}`, "A page"]);
    assert.equal(data.account.affiliateCookieDays, 30);
    assert.deepEqual(button.tipSettings, { min: 5 });
  });
});
