import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const NOW = new Date("2026-12-24T12:00:00Z");
const seconds = (date) => Math.floor(date.getTime() / 1000);
const later = (minutes) => new Date(NOW.getTime() + minutes * 60_000);

function world({ session = {}, link = {}, owner = {}, code = null, on = {} } = {}) {
  const sessions = new Map();
  sessions.set("cs_old", {
    id: "cs_old", url: "https://checkout.stripe.com/c/pay/cs_old", status: "open", mode: "payment", locale: "pl", customer: null,
    expires_at: seconds(later(23 * 60)),
    metadata: { guild_id: "g1", product_id: "p1", pay_link_id: "pl_12345678", discord_user_id: "1" },
    line_items: { data: [{ description: "VIP", quantity: 1, price: { id: "price_1", currency: "pln", unit_amount: 1500 } }] },
    ...session,
  });
  const row = {
    id: "pl_12345678", url: "https://checkout.stripe.com/c/pay/cs_old", sessionId: "cs_old", status: "PENDING", guildId: "g1", sellerId: "u1",
    codeId: code ? "code_1" : null, expiresAt: later(23 * 60), createdAt: later(-60), ...link,
  };
  const created = [];
  const accounts = new Set();
  const prisma = {
    payLink: {
      findUnique: async () => ({ ...row }),
      updateMany: async ({ where, data }) => {
        await on.move?.(row);
        if (row.sessionId !== where.sessionId || !where.status.in.includes(row.status)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
    guild: { findUnique: async () => ({ owner: { id: "u1", stripeAccountId: "acct_1", deletedAt: null, deletionRequestedAt: null, ...owner } }) },
    productCode: {
      findFirst: async () => (code ? { ...code } : null),
      updateMany: async ({ data }) => {
        Object.assign(code, data);
        return { count: 1 };
      },
    },
  };
  const stripe = {
    accounts: { retrieve: async () => ({ metadata: {} }) },
    checkout: {
      sessions: {
        retrieve: async (id, _params, options) => {
          accounts.add(options.stripeAccount);
          return structuredClone(sessions.get(id));
        },
        create: async (params, options) => {
          accounts.add(options.stripeAccount);
          created.push(params);
          const id = `cs_new${created.length}`;
          const made = { id, url: `https://checkout.stripe.com/c/pay/${id}`, status: "open", expires_at: params.expires_at, locale: params.locale, metadata: params.metadata, mode: params.mode };
          sessions.set(id, made);
          await on.create?.(sessions, row);
          return structuredClone(made);
        },
        update: async (id, { metadata }) => Object.assign(sessions.get(id).metadata, metadata),
        expire: async (id) => {
          await on.expire?.(id, sessions, row);
          if (sessions.get(id).status !== "open") throw new Error("not open");
          sessions.get(id).status = "expired";
          return { status: "expired" };
        },
      },
    },
  };
  const open = () => [...sessions.values()].filter((item) => item.status === "open").map((item) => item.id);
  return { prisma, stripe, sessions, row, created, accounts, open, code };
}

async function switcher(w) {
  const fees = await loadModule("src/lib/fees.js", { "@/lib/plans": { PLAN_FIELDS: {}, feePercentFor: () => 5 } }, { process: { env: {} } }).catch(() => null);
  return loadModule("src/lib/pay-language.js", {
    "@/lib/prisma": { prisma: w.prisma },
    "@/lib/stripe": { getBaseUrl: () => "https://quickpay.example", getStripe: () => w.stripe },
    "@/lib/fees": { feePercentForUser: () => 5, applicationFee: fees?.applicationFee ?? ((amount, percent) => Math.round((amount * percent) / 100)) },
    "@/lib/plans": { PLAN_FIELDS: {} },
  });
}

const plain = (value) => JSON.parse(JSON.stringify(value));

test("another language opens the same checkout again and closes the old page", async () => {
  const w = world();
  const { payLinkInLanguage } = await switcher(w);
  assert.deepEqual(plain(await payLinkInLanguage("pl_12345678", "ja", NOW)), { url: "https://checkout.stripe.com/c/pay/cs_new1" });
  assert.deepEqual(w.open(), ["cs_new1"]);
  assert.equal(w.row.sessionId, "cs_new1");
  assert.equal(w.row.url, "https://checkout.stripe.com/c/pay/cs_new1");
  assert.equal(w.row.status, "PENDING");
  assert.deepEqual([...w.accounts], ["acct_1"]);
  assert.deepEqual(plain(w.created[0]), {
    mode: "payment",
    locale: "ja",
    line_items: [{ quantity: 1, price_data: { currency: "pln", unit_amount: 1500, product_data: { name: "VIP" } } }],
    payment_intent_data: { application_fee_amount: 75 },
    metadata: { guild_id: "g1", product_id: "p1", pay_link_id: "pl_12345678", discord_user_id: "1" },
    expires_at: seconds(later(23 * 60)),
    success_url: "https://quickpay.example/paid?guild=g1&lang=ja",
    cancel_url: "https://quickpay.example/pay/pl_12345678/canceled?lang=ja",
  });
  assert.equal(w.sessions.get("cs_old").metadata.replaced, "language");

  // The same language again makes nothing new, and a third one starts from the current page.
  await payLinkInLanguage("pl_12345678", "ja", NOW);
  assert.equal(w.created.length, 1);
});

test("a role subscription keeps its price, fee and returning customer", async () => {
  const w = world({ session: { mode: "subscription", customer: "cus_1" } });
  const { payLinkInLanguage } = await switcher(w);
  await payLinkInLanguage("pl_12345678", "de", NOW);
  const params = plain(w.created[0]);
  assert.equal(params.mode, "subscription");
  assert.deepEqual(params.line_items, [{ price: "price_1", quantity: 1 }]);
  assert.deepEqual(params.subscription_data, { application_fee_percent: 5, metadata: params.metadata });
  assert.equal(params.customer, "cus_1");
  assert.equal(params.payment_intent_data, undefined);
});

test("a held code stays held for as long as the new page can be paid", async () => {
  const code = { id: "code_1", reservedUntil: later(20) };
  const w = world({ code, session: { expires_at: seconds(later(10)) }, link: { expiresAt: later(10), createdAt: later(-21) } });
  const { payLinkInLanguage } = await switcher(w);
  await payLinkInLanguage("pl_12345678", "fr", NOW);
  assert.equal(w.created[0].expires_at, seconds(later(31)));
  assert.equal(w.row.expiresAt.getTime(), later(31).getTime());
  assert.equal(code.reservedUntil.getTime(), later(41).getTime());

  const lost = world({ session: { expires_at: seconds(later(10)) }, link: { codeId: "code_1", expiresAt: later(10), createdAt: later(-21) } });
  assert.deepEqual(plain(await (await switcher(lost)).payLinkInLanguage("pl_12345678", "fr", NOW)), { gone: true });
  assert.equal(lost.created.length, 0);
});

test("changing the language never keeps a link open past its first day", async () => {
  const w = world({ session: { expires_at: seconds(later(5)) }, link: { expiresAt: later(5), createdAt: later(5 - 24 * 60) } });
  const { payLinkInLanguage } = await switcher(w);
  assert.deepEqual(plain(await payLinkInLanguage("pl_12345678", "fr", NOW)), { url: "https://checkout.stripe.com/c/pay/cs_old" });
  assert.equal(w.created.length, 0);
});

test("a checkout paid in another tab is not opened twice", async () => {
  const w = world({ on: { create: (sessions) => { sessions.get("cs_old").status = "complete"; } } });
  const { payLinkInLanguage } = await switcher(w);
  assert.deepEqual(plain(await payLinkInLanguage("pl_12345678", "fr", NOW)), { gone: true });
  assert.deepEqual(w.open(), []);
  assert.equal(w.row.sessionId, "cs_old", "the paid session stays on the link, so its sale is recorded");
});

test("two tabs changing the language at once end up on one page", async () => {
  const w = world({ on: { move: (row) => { if (row.sessionId === "cs_old") Object.assign(row, { sessionId: "cs_other", url: "https://checkout.stripe.com/c/pay/cs_other" }); } } });
  const { payLinkInLanguage } = await switcher(w);
  assert.deepEqual(plain(await payLinkInLanguage("pl_12345678", "fr", NOW)), { url: "https://checkout.stripe.com/c/pay/cs_other" });
  assert.deepEqual(w.open(), []);
});

test("a link closed while its language changed stays closed", async () => {
  const w = world({ on: { move: (row) => { row.status = "EXPIRED"; } } });
  const { payLinkInLanguage } = await switcher(w);
  assert.deepEqual(plain(await payLinkInLanguage("pl_12345678", "fr", NOW)), { gone: true });
  assert.deepEqual(w.open(), []);
});

test("a switch that stopped halfway is finished by the next one", async () => {
  const w = world({ session: { status: "expired" } });
  w.sessions.get("cs_old").metadata.replaced = "language";
  const { payLinkInLanguage } = await switcher(w);
  assert.deepEqual(plain(await payLinkInLanguage("pl_12345678", "fr", NOW)), { url: "https://checkout.stripe.com/c/pay/cs_new1" });
  assert.equal(w.created[0].metadata.replaced, undefined);

  const closed = world({ session: { status: "expired" } });
  assert.deepEqual(plain(await (await switcher(closed)).payLinkInLanguage("pl_12345678", "fr", NOW)), { gone: true });
});

test("a link of a seller without Stripe, of another seller, or past its time is gone", async () => {
  for (const options of [{ owner: { stripeAccountId: null } }, { owner: { id: "u2" } }, { owner: { deletedAt: NOW } }, { link: { status: "EXPIRED" } }, { link: { expiresAt: later(-1) } }]) {
    const w = world(options);
    assert.deepEqual(plain(await (await switcher(w)).payLinkInLanguage("pl_12345678", "fr", NOW)), { gone: true }, JSON.stringify(options));
    assert.equal(w.created.length, 0);
  }
});

function goneWorld({ answer, links = [], paid = [], linked = true }) {
  const user = { id: "u1", stripeAccountId: linked ? "acct_1" : null };
  const marked = [];
  const prisma = {
    user: {
      findUnique: async ({ where }) => (user.stripeAccountId === where.stripeAccountId ? { id: user.id } : null),
      updateMany: async ({ where, data }) => {
        if (user.stripeAccountId !== where.stripeAccountId) return { count: 0 };
        Object.assign(user, data);
        return { count: 1 };
      },
    },
    payLink: { findMany: async () => links.map((id) => ({ id })) },
    sale: { findMany: async () => paid.map((payLinkId) => ({ payLinkId })) },
  };
  const stripe = { accounts: { retrieve: async () => { if (answer instanceof Error) throw answer; return answer; } } };
  const load = () => loadModule("src/lib/stripe-gone.js", {
    "@/lib/prisma": { prisma },
    "@/lib/pay-link": { markCheckout: async ({ id }, status) => marked.push([id, status]) },
  }, { console: { ...console, warn: () => {} } });
  return { user, marked, stripe, load };
}

test("a Stripe account that left the platform is unlinked and its unpaid checkouts are closed", async () => {
  const revoked = Object.assign(new Error("Application access may have been revoked."), { type: "StripePermissionError", code: "account_invalid" });
  const w = goneWorld({ answer: revoked, links: ["pl_a", "pl_b"], paid: ["pl_b"] });
  const { forgetDeauthorizedAccount } = await w.load();
  assert.equal(await forgetDeauthorizedAccount(w.stripe, "acct_1"), true);
  assert.equal(w.user.stripeAccountId, null);
  assert.deepEqual(w.marked, [["pl_a", "EXPIRED"]]);
});

test("a late event about an account connected again changes nothing, and no clear answer from Stripe is asked again", async () => {
  const back = goneWorld({ answer: { id: "acct_1" }, links: ["pl_a"] });
  assert.equal(await (await back.load()).forgetDeauthorizedAccount(back.stripe, "acct_1"), false);
  assert.equal(back.user.stripeAccountId, "acct_1");

  const down = goneWorld({ answer: Object.assign(new Error("connection reset"), { type: "StripeConnectionError" }) });
  const { forgetDeauthorizedAccount } = await down.load();
  await assert.rejects(forgetDeauthorizedAccount(down.stripe, "acct_1"), /connection reset/);
  assert.equal(down.user.stripeAccountId, "acct_1");
});
