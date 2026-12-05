import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import Stripe from "stripe";

import {
  CHECK,
  CONNECT_EVENTS,
  NO_EVENT,
  NOT_OURS,
  NOT_PAID,
  NOTHING,
  PARTIAL,
  PLATFORM_EVENTS,
  RECORDED,
  RESEND,
  REVERSED,
  decide,
  formatReport,
  listAll,
  parseArgs,
  readEnv,
  readOnly,
  readOnlyStripe,
  reconcile,
  reconcileRows,
  redact,
} from "../scripts/webhook-reconcile.mjs";

const SCRIPT = fileURLToPath(new URL("../scripts/stripe-webhook-reconcile.mjs", import.meta.url));
const MODULE = fileURLToPath(new URL("../scripts/webhook-reconcile.mjs", import.meta.url));
const NOW = new Date("2026-11-25T12:00:00Z");
const ts = (iso) => Math.floor(Date.parse(iso) / 1000);

function facts(overrides = {}) {
  return {
    sales: new Map(),
    disputes: new Map(),
    payLinks: new Map(),
    reserved: new Set(),
    usersById: new Map(),
    usersBySubscription: new Map(),
    intents: new Map(),
    charges: new Map(),
    subscriptions: new Map(),
    ...overrides,
  };
}

const row = (type, object, account = "acct_1", origin = "event") => ({ origin, id: "evt_x", type, account, created: 1, object });

const session = (extra = {}) => ({
  id: "cs_1",
  mode: "payment",
  payment_status: "paid",
  payment_intent: "pi_1",
  amount_total: 1999,
  currency: "pln",
  metadata: { guild_id: "g1" },
  ...extra,
});

const sale = (extra = {}) => ({
  id: "sale_1",
  paymentIntentId: "pi_1",
  delivered: true,
  deliveryError: null,
  refundedAt: null,
  disputeId: null,
  disputeStatus: null,
  disputeClosedAt: null,
  disputeOutcome: null,
  sellerAccount: "acct_1",
  ...extra,
});

const intent = (extra = {}) => ({
  id: "pi_1",
  status: "succeeded",
  application: "ca_quickpay",
  latest_charge: { id: "ch_1", refunded: false, amount_refunded: 0, disputed: false },
  ...extra,
});

test("the CLI takes --since and an optional --until and rejects anything else", () => {
  assert.throws(() => parseArgs([], NOW), /usage: node scripts\/stripe-webhook-reconcile\.mjs --since/);
  assert.throws(() => parseArgs(["--since", "2026-07-29", "--commit"], NOW), /unknown argument: --commit/);
  assert.throws(() => parseArgs(["--since", "29.07.2026"], NOW), /YYYY-MM-DD/);
  assert.throws(() => parseArgs(["--since", "2026-02-31"], NOW), /not a valid date/);
  assert.throws(() => parseArgs(["--since", "2026-02-30T10:00:00Z"], NOW), /not a valid date/);
  assert.throws(() => parseArgs(["--since", "2026-07-29T10:00:00"], NOW), /with a zone/);
  assert.throws(() => parseArgs(["--since", "2026-08-01", "--until", "2026-07-29"], NOW), /before --until/);
  assert.throws(() => parseArgs(["--since", "2026-12-01"], NOW), /before now/);
  assert.throws(() => parseArgs(["--since", "2026-07-29", "--since", "2026-07-30"], NOW), /twice/);

  const open = parseArgs(["--since", "2026-07-29"], NOW);
  assert.equal(open.since.toISOString(), "2026-07-29T00:00:00.000Z");
  assert.equal(open.until.toISOString(), NOW.toISOString());

  const closed = parseArgs(["--since=2026-07-29", "--until=2026-11-20"], NOW);
  assert.equal(closed.until.toISOString(), "2026-11-20T23:59:59.000Z");

  const exact = parseArgs(["--since", "2026-07-29T10:00:00+02:00", "--until", "2099-01-01"], NOW);
  assert.equal(exact.since.toISOString(), "2026-07-29T08:00:00.000Z");
  assert.equal(exact.until.toISOString(), NOW.toISOString());
});

test("explicit STRIPE_SECRET_KEY and DATABASE_URL are required and the key kind is checked", () => {
  assert.throws(() => readEnv({ DATABASE_URL: "postgresql://x@127.0.0.1/db" }), /STRIPE_SECRET_KEY is not set/);
  assert.throws(() => readEnv({ STRIPE_SECRET_KEY: "sk_test_abc" }), /DATABASE_URL is not set/);
  assert.throws(() => readEnv({ STRIPE_SECRET_KEY: "pk_live_abc", DATABASE_URL: "postgresql://x@h/db" }), /not a Stripe secret or restricted key/);
  const live = readEnv({ STRIPE_SECRET_KEY: "rk_live_abc", DATABASE_URL: "postgresql://x@h/db", STRIPE_CONNECT_APPLICATION_ID: "ca_1" });
  assert.deepEqual([live.mode, live.restricted, live.applicationId], ["live", true, "ca_1"]);
  assert.equal(readEnv({ STRIPE_SECRET_KEY: "sk_test_abc", DATABASE_URL: "postgresql://x@h/db" }).applicationId, null);
});

test("secrets never reach the output", () => {
  const key = ["sk", "live", "51SecretValueThatMustNotLeak"].join("_");
  const url = "postgresql://postgres.ref:hunter2hunter2@db.example.com:6543/postgres";
  const text = redact(`key ${key} url ${url} other rk_live_xyz123 whsec_abc123`, [key, url]);
  assert.ok(!text.includes("SecretValue"));
  assert.ok(!text.includes("hunter2"));
  assert.ok(!text.includes("rk_live_xyz123"));
  assert.ok(!text.includes("whsec_abc123"));
});

test("the script never loads a .env file and refuses to start without explicit env", () => {
  const dir = mkdtempSync(join(tmpdir(), "reconcile-env-"));
  try {
    writeFileSync(join(dir, ".env"), "STRIPE_SECRET_KEY=sk_test_from_dotenv\nDATABASE_URL=postgresql://nobody@127.0.0.1:1/none\n");
    const base = { PATH: process.env.PATH, HOME: dir };
    const run = (env, args = ["--since", "2026-07-29"]) =>
      spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, env: { ...base, ...env }, encoding: "utf8", timeout: 20000 });

    const bare = run({});
    assert.equal(bare.status, 1);
    assert.match(bare.stderr, /STRIPE_SECRET_KEY is not set in the environment/);

    const keyOnly = run({ STRIPE_SECRET_KEY: "sk_test_given_explicitly" });
    assert.equal(keyOnly.status, 1);
    assert.match(keyOnly.stderr, /DATABASE_URL is not set in the environment/);
    assert.ok(!keyOnly.stderr.includes("sk_test_given_explicitly"));

    const usage = run({}, []);
    assert.equal(usage.status, 1);
    assert.match(usage.stderr, /usage:/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  for (const file of [SCRIPT, MODULE]) {
    const source = readFileSync(file, "utf8");
    assert.ok(!/dotenv/.test(source), `${file} must not load dotenv`);
    assert.ok(!/(INSERT|UPDATE|DELETE|TRUNCATE|ALTER|DROP)\s/i.test(source.replace(/"[^"]*"/g, "")), `${file} has no write SQL`);
  }
});

test("the Stripe wrapper only reads, sends Stripe-Account as a header and makes only GET requests", async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    const headers = new Headers(init?.headers ?? {});
    calls.push({ url: String(url), method: init?.method ?? "GET", account: headers.get("stripe-account") });
    return new Response(JSON.stringify({ object: "list", data: [], has_more: false, id: "x" }), {
      status: 200,
      headers: { "content-type": "application/json", "request-id": "req_test" },
    });
  };
  const stripe = new Stripe("sk_test_offline", { httpClient: Stripe.createFetchHttpClient(fakeFetch), maxNetworkRetries: 0 });
  const api = readOnlyStripe(stripe, { pause: 0 });

  assert.deepEqual(Object.keys(api).sort(), ["charge", "listDisputes", "listEvents", "listRefunds", "listSessions", "paymentIntent", "subscription"]);
  assert.ok(Object.isFrozen(api));

  await api.listEvents({ types: CONNECT_EVENTS, delivery_success: false, limit: 100 }, "acct_1");
  await api.listEvents({ types: PLATFORM_EVENTS, delivery_success: false, limit: 100 }, null);
  await api.listSessions({ status: "complete", limit: 100 }, "acct_1");
  await api.listRefunds({ limit: 100, expand: ["data.charge"] }, "acct_1");
  await api.listDisputes({ limit: 100 }, "acct_1");
  await api.paymentIntent("pi_1", "acct_1");
  await api.charge("ch_1", "acct_1");
  await api.subscription("sub_1");

  assert.equal(calls.length, 8);
  assert.ok(calls.every((call) => call.method === "GET"));
  assert.ok(calls.every((call) => !call.url.includes("stripeAccount")));
  assert.deepEqual(calls.map((call) => call.account), ["acct_1", null, "acct_1", "acct_1", "acct_1", "acct_1", "acct_1", null]);
  assert.match(calls[0].url, /\/v1\/events\?.*delivery_success=false/);
  assert.match(calls[5].url, /\/v1\/payment_intents\/pi_1\?expand/);
});

test("the Stripe wrapper pauses before every request", async () => {
  const waits = [];
  const stripe = { subscriptions: { retrieve: async (id) => ({ id }) } };
  const api = readOnlyStripe(stripe, { pause: 75, sleep: async (ms) => waits.push(ms) });
  await api.subscription("sub_1");
  await api.subscription("sub_2");
  assert.deepEqual(waits, [75, 75]);
});

test("pagination follows starting_after with a page size of 100 and stops at the page cap", async () => {
  const pages = [];
  const list = async (params) => {
    pages.push(params);
    const start = params.starting_after ? Number(params.starting_after.slice(4)) + 1 : 0;
    return { data: [{ id: `evt_${start}` }], has_more: true };
  };
  const result = await listAll(list, { created: { gte: 1 } }, "acct_1", { maxPages: 3 });
  assert.equal(result.truncated, true);
  assert.deepEqual(result.items.map((item) => item.id), ["evt_0", "evt_1", "evt_2"]);
  assert.deepEqual(pages.map((page) => [page.limit, page.starting_after]), [[100, undefined], [100, "evt_0"], [100, "evt_1"]]);

  const done = await listAll(async () => ({ data: [{ id: "a" }], has_more: false }), {}, null);
  assert.equal(done.truncated, false);
});

function sqlClient({ readOnly: mode = "on", tables = {} } = {}) {
  const queries = [];
  return {
    queries,
    query: async (text, params = []) => {
      const sql = text.replace(/\s+/g, " ").trim();
      queries.push(sql);
      if (/^SHOW transaction_read_only/.test(sql)) return { rows: [{ transaction_read_only: mode }] };
      if (!/^\s*SELECT/i.test(sql)) return { rows: [] };
      if (/"users" WHERE "stripeAccountId" IS NOT NULL/.test(sql)) return { rows: tables.accounts ?? [] };
      if (/"users" WHERE "stripeSubscriptionId" IS NOT NULL/.test(sql)) return { rows: tables.subscribers ?? [] };
      if (/FROM "quicksystems"."sales"/.test(sql)) return { rows: (tables.sales ?? []).filter((row) => params[0].includes(row.paymentIntentId)) };
      if (/"sale_disputes"/.test(sql)) {
        return { rows: (tables.disputes ?? []).filter((row) => params[0].includes(row.id) || params[1].includes(row.saleId)) };
      }
      if (/"pay_links"/.test(sql)) return { rows: (tables.payLinks ?? []).filter((row) => params[0].includes(row.sessionId)) };
      if (/"product_codes"/.test(sql)) return { rows: (tables.reserved ?? []).filter((id) => params[0].includes(id)).map((id) => ({ reservedBy: id })) };
      if (/FROM "quicksystems"."users" WHERE "id" = ANY/.test(sql)) {
        return { rows: (tables.users ?? []).filter((row) => params[0].includes(row.id) || params[1].includes(row.stripeSubscriptionId)) };
      }
      throw new Error(`unexpected query ${sql}`);
    },
  };
}

test("database access runs inside a READ ONLY transaction that is always rolled back", async () => {
  const client = sqlClient();
  const rows = await readOnly(client, (select) => select(`SELECT "id" FROM "quicksystems"."users" WHERE "stripeAccountId" IS NOT NULL`));
  assert.deepEqual(rows, []);
  assert.match(client.queries[0], /^BEGIN TRANSACTION .*READ ONLY$/);
  assert.equal(client.queries.at(-1), "ROLLBACK");

  const writes = sqlClient();
  await assert.rejects(readOnly(writes, (select) => select(`UPDATE "quicksystems"."sales" SET "delivered" = true`)), /only single SELECT/);
  await assert.rejects(readOnly(writes, (select) => select(`SELECT 1; DELETE FROM "quicksystems"."sales"`)), /only single SELECT/);
  assert.ok(!writes.queries.some((sql) => /UPDATE|DELETE/.test(sql)));
  assert.equal(writes.queries.filter((sql) => sql === "ROLLBACK").length, 2);

  const notReadOnly = sqlClient({ readOnly: "off" });
  let ran = false;
  await assert.rejects(readOnly(notReadOnly, async () => { ran = true; }), /did not open a read only transaction/);
  assert.equal(ran, false);
  assert.equal(notReadOnly.queries.at(-1), "ROLLBACK");
});

test("paid checkouts: RESEND only when paid, ours, no sale, not refunded and not disputed", () => {
  const ca = "ca_quickpay";
  const intents = (value) => new Map([["acct_1:pi_1", value]]);
  const cases = [
    [row("checkout.session.completed", session()), facts({ intents: intents(intent()) }), RESEND],
    [row("checkout.session.async_payment_succeeded", session()), facts({ intents: intents(intent()) }), RESEND],
    [row("checkout.session.completed", session({ payment_status: "unpaid" })), facts(), NOT_PAID],
    [row("checkout.session.completed", session({ payment_intent: null })), facts(), NOT_PAID],
    [row("checkout.session.completed", session({ metadata: {} })), facts(), NOT_OURS],
    [row("checkout.session.completed", session({ mode: "subscription" })), facts(), NOT_OURS],
    [row("checkout.session.completed", session()), facts({ sales: new Map([["pi_1", sale()]]) }), RECORDED],
    [row("checkout.session.completed", session()), facts({ sales: new Map([["pi_1", sale({ sellerAccount: "acct_2" })]]) }), CHECK],
    [row("checkout.session.completed", session()), facts({ intents: intents(intent({ application: "ca_other" })) }), NOT_OURS],
    [row("checkout.session.completed", session()), facts({ intents: intents(intent({ status: "processing" })) }), NOT_PAID],
    [row("checkout.session.completed", session()), facts({ intents: intents(intent({ latest_charge: { refunded: true } })) }), REVERSED],
    [row("checkout.session.completed", session()), facts({ intents: intents(intent({ latest_charge: { amount_refunded: 100 } })) }), REVERSED],
    [row("checkout.session.completed", session()), facts({ intents: intents(intent({ latest_charge: { disputed: true } })) }), REVERSED],
    [row("checkout.session.completed", session()), facts({ intents: intents({ error: "resource_missing" }) }), CHECK],
    [row("checkout.session.completed", session()), facts(), CHECK],
  ];
  for (const [input, known, expected] of cases) {
    assert.equal(decide(input, known, ca).decision, expected, JSON.stringify([input.object, expected]));
  }
  assert.match(decide(row("checkout.session.completed", session()), facts({ intents: intents(intent({ application: "ca_other" })) }), null).reason, /application not checked/);
  assert.match(
    decide(row("checkout.session.completed", session()), facts({ sales: new Map([["pi_1", sale({ delivered: false, deliveryError: "Out of codes" })]]) })).reason,
    /not delivered: Out of codes/
  );
});

test("refund and dispute decisions", () => {
  const charge = { id: "ch_1", payment_intent: "pi_1", refunded: true, amount: 1999, currency: "pln" };
  const withSale = (extra) => facts({ sales: new Map([["pi_1", sale(extra)]]) });
  assert.equal(decide(row("charge.refunded", charge), withSale()).decision, RESEND);
  assert.equal(decide(row("charge.refunded", charge), withSale({ refundedAt: new Date() })).decision, RECORDED);
  assert.equal(decide(row("charge.refunded", { ...charge, refunded: false }), withSale()).decision, PARTIAL);
  assert.equal(decide(row("charge.refunded", charge), facts()).decision, REVERSED);
  assert.equal(decide(row("charge.refunded", charge, "acct_1", "stripe"), facts()).decision, NOT_OURS);
  assert.equal(decide(row("charge.refunded", charge), withSale({ sellerAccount: "acct_9" })).decision, CHECK);
  assert.equal(decide(row("charge.refunded", charge, null), withSale()).decision, NOT_OURS);

  const dispute = { id: "dp_1", payment_intent: "pi_1", status: "needs_response", amount: 1999, currency: "pln" };
  const recorded = (row) => new Map([["dp_1", { id: "dp_1", saleId: "sale_1", status: "needs_response", outcome: null, closedAt: null, ...row }]]);
  assert.equal(decide(row("charge.dispute.created", dispute), withSale()).decision, RESEND);
  assert.equal(decide(row("charge.dispute.created", dispute), facts({ sales: new Map([["pi_1", sale()]]), disputes: recorded() })).decision, RECORDED);
  assert.equal(decide(row("charge.dispute.created", dispute), withSale({ disputeId: "dp_1", disputeStatus: "needs_response" })).decision, RECORDED);
  assert.equal(decide(row("charge.dispute.updated", { ...dispute, status: "under_review" }), facts({ sales: new Map([["pi_1", sale()]]), disputes: recorded() })).decision, RECORDED);
  assert.equal(
    decide(row("charge.dispute.updated", { ...dispute, status: "under_review" }, "acct_1", "stripe"), facts({ sales: new Map([["pi_1", sale()]]), disputes: recorded() })).decision,
    RESEND
  );
  assert.equal(decide(row("charge.dispute.closed", { ...dispute, status: "lost" }), facts({ sales: new Map([["pi_1", sale()]]), disputes: recorded() })).decision, RESEND);
  assert.equal(decide(row("charge.dispute.closed", { ...dispute, status: "lost" }), facts({ sales: new Map([["pi_1", sale()]]), disputes: recorded({ closedAt: new Date(), outcome: "lost" }) })).decision, RECORDED);
  assert.equal(decide(row("charge.dispute.closed", { ...dispute, status: "won" }), withSale()).decision, RESEND);
  assert.equal(decide(row("charge.dispute.created", dispute), facts({ sales: new Map([["pi_1", sale()]]), disputes: recorded({ saleId: "sale_other" }) })).decision, CHECK);
  assert.equal(decide(row("charge.dispute.created", dispute), facts()).decision, REVERSED);
  assert.equal(decide(row("charge.dispute.created", dispute, "acct_1", "stripe"), facts()).decision, NOT_OURS);

  const viaCharge = { id: "dp_2", charge: "ch_7", status: "needs_response" };
  assert.equal(decide(row("charge.dispute.created", viaCharge), facts()).decision, CHECK);
  const resolved = facts({ sales: new Map([["pi_7", sale({ id: "sale_7", paymentIntentId: "pi_7" })]]), charges: new Map([["acct_1:ch_7", { id: "ch_7", payment_intent: "pi_7" }]]) });
  assert.equal(decide(row("charge.dispute.created", viaCharge), resolved).decision, RESEND);
});

test("expired and failed checkouts compare with pay links and reservations", () => {
  const expired = row("checkout.session.expired", { id: "cs_1", metadata: { guild_id: "g1" } });
  const link = (extra) => new Map([["cs_1", { id: "pl_1", sessionId: "cs_1", status: "PENDING", discountCodeId: null, discountReleased: false, ...extra }]]);
  assert.equal(decide(expired, facts()).decision, NOTHING);
  assert.equal(decide(expired, facts({ payLinks: link() })).decision, RESEND);
  assert.equal(decide(expired, facts({ payLinks: link({ status: "CANCELED" }) })).decision, RESEND);
  assert.equal(decide(expired, facts({ payLinks: link({ status: "EXPIRED" }) })).decision, RECORDED);

  const failed = row("checkout.session.async_payment_failed", { id: "cs_1", metadata: { guild_id: "g1" } });
  assert.equal(decide(failed, facts()).decision, NOTHING);
  assert.equal(decide(failed, facts({ payLinks: link() })).decision, RECORDED);
  assert.equal(decide(failed, facts({ payLinks: link(), reserved: new Set(["pl_1"]) })).decision, RESEND);
  assert.equal(decide(failed, facts({ payLinks: link({ discountCodeId: "code_1" }) })).decision, RESEND);
  assert.equal(decide(failed, facts({ payLinks: link({ discountCodeId: "code_1", discountReleased: true }) })).decision, RECORDED);
  assert.equal(decide(row("checkout.session.async_payment_failed", { id: "cs_1", metadata: {} }), facts()).decision, NOT_OURS);
});

test("Pro subscriptions compare the user's plan with the subscription's current status", () => {
  const user = (extra) => ({ id: "u1", stripeSubscriptionId: "sub_1", stripeSubscriptionStatus: "active", accountType: "PRO", deletedAt: null, ...extra });
  const subs = (status) => new Map([["sub_1", { id: "sub_1", status }]]);
  const pro = row("checkout.session.completed", { id: "cs_p", mode: "subscription", payment_status: "paid", subscription: "sub_1", metadata: { plan: "pro", userId: "u1" } }, null);

  assert.equal(decide(pro, facts({ usersById: new Map([["u1", user()]]), subscriptions: subs("active") })).decision, RECORDED);
  assert.equal(decide(pro, facts({ usersById: new Map([["u1", user({ accountType: "BASIC", stripeSubscriptionId: null, stripeSubscriptionStatus: null })]]), subscriptions: subs("active") })).decision, RESEND);
  assert.equal(decide(pro, facts({ usersById: new Map([["u1", user({ stripeSubscriptionId: "sub_0" })]]), subscriptions: subs("active") })).decision, CHECK);
  assert.equal(decide(pro, facts({ usersById: new Map([["u1", user({ deletedAt: new Date() })]]), subscriptions: subs("active") })).decision, CHECK);
  assert.equal(decide(pro, facts({ subscriptions: subs("active") })).decision, CHECK);
  assert.equal(decide({ ...pro, object: { ...pro.object, payment_status: "unpaid" } }, facts()).decision, NOT_PAID);
  assert.equal(decide({ ...pro, object: { ...pro.object, metadata: {} } }, facts()).decision, NOT_OURS);
  assert.equal(decide(row("checkout.session.completed", { id: "cs_q", mode: "payment" }, null), facts()).decision, NOT_OURS);

  const updated = row("customer.subscription.updated", { id: "sub_1", status: "active" }, null);
  const bySub = (extra) => new Map([["sub_1", user(extra)]]);
  assert.equal(decide(updated, facts({ usersBySubscription: bySub(), subscriptions: subs("active") })).decision, RECORDED);
  assert.equal(decide(updated, facts({ usersBySubscription: bySub(), subscriptions: subs("past_due") })).decision, RESEND);
  assert.equal(decide(updated, facts({ usersBySubscription: bySub({ accountType: "BASIC", stripeSubscriptionStatus: "past_due" }), subscriptions: subs("past_due") })).decision, RECORDED);
  assert.equal(decide(updated, facts({ subscriptions: subs("active") })).decision, NOT_OURS);
  assert.equal(decide(updated, facts({ usersBySubscription: bySub() })).decision, CHECK);
  assert.equal(decide({ ...updated, account: "acct_1" }, facts()).decision, NOT_OURS);

  const deleted = row("customer.subscription.deleted", { id: "sub_1", status: "canceled" }, null);
  assert.equal(decide(deleted, facts({ usersBySubscription: bySub() })).decision, RESEND);
  assert.equal(decide(deleted, facts({ usersBySubscription: bySub({ accountType: "BASIC", stripeSubscriptionStatus: "canceled" }) })).decision, RECORDED);
  assert.equal(decide(deleted, facts({ usersById: new Map([["u1", user({ stripeSubscriptionId: "sub_2" })]]) })).decision, NOT_OURS);
});

test("object rows that duplicate a failed event are dropped and the rest become MANUAL (no event to resend)", () => {
  const known = facts({ intents: new Map([["acct_1:pi_1", intent()], ["acct_1:pi_2", intent({ id: "pi_2" })]]) });
  const events = [{ ...row("checkout.session.completed", session()), id: "evt_1", created: 20 }];
  const objects = [
    { ...row("checkout.session.completed", session(), "acct_1", "stripe"), id: null },
    { ...row("checkout.session.completed", session({ id: "cs_2", payment_intent: "pi_2" }), "acct_1", "stripe"), id: null, created: 5 },
    { ...row("checkout.session.completed", session({ id: "cs_2", payment_intent: "pi_2" }), "acct_1", "stripe"), id: null, created: 5 },
    { ...row("checkout.session.completed", session({ id: "cs_3", payment_status: "unpaid" }), "acct_1", "stripe"), id: null },
  ];
  const result = reconcileRows({ events, objects, facts: known, applicationId: "ca_quickpay" });
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].decision, RESEND);
  assert.equal(result.events[0].amount, "19.99 PLN");
  assert.equal(result.gaps.length, 1);
  assert.equal(result.gaps[0].object, "cs_2");
  assert.equal(result.gaps[0].decision, NO_EVENT);
  assert.equal(result.objectsChecked, 2);
});

test("event rows are sorted in the resend order of the recovery doc", () => {
  const known = facts({ sales: new Map([["pi_1", sale()]]), payLinks: new Map([["cs_9", { id: "pl", sessionId: "cs_9", status: "PENDING" }]]) });
  const events = [
    { ...row("checkout.session.expired", { id: "cs_9" }), id: "evt_exp", created: 1 },
    { ...row("charge.dispute.closed", { id: "dp_1", payment_intent: "pi_1", status: "won" }), id: "evt_closed", created: 2 },
    { ...row("charge.dispute.created", { id: "dp_1", payment_intent: "pi_1", status: "needs_response" }), id: "evt_open", created: 3 },
    { ...row("charge.refunded", { id: "ch_1", payment_intent: "pi_1", refunded: true }), id: "evt_ref", created: 4 },
    { ...row("checkout.session.completed", session()), id: "evt_late", created: 9 },
    { ...row("checkout.session.completed", session({ id: "cs_0" })), id: "evt_early", created: 8 },
  ];
  const result = reconcileRows({ events, objects: [], facts: known });
  assert.deepEqual(result.events.map((item) => item.event), ["evt_early", "evt_late", "evt_ref", "evt_open", "evt_closed", "evt_exp"]);
});

function stripeApi(data) {
  const calls = [];
  const list = (name) => async (params, account) => {
    calls.push({ name, params, account });
    const source = data[name]?.[account ?? "platform"] ?? [];
    const filtered = name === "events" ? source.filter((event) => event.created >= params.created.gte && event.created <= params.created.lte) : source;
    return { data: filtered, has_more: false };
  };
  return {
    calls,
    api: {
      listEvents: list("events"),
      listSessions: list("sessions"),
      listRefunds: list("refunds"),
      listDisputes: list("disputes"),
      paymentIntent: async (id, account) => {
        calls.push({ name: "paymentIntent", id, account });
        const found = data.intents?.[`${account}:${id}`];
        if (!found) throw Object.assign(new Error("No such payment_intent"), { code: "resource_missing" });
        return found;
      },
      charge: async (id, account) => {
        calls.push({ name: "charge", id, account });
        return data.charges?.[`${account}:${id}`];
      },
      subscription: async (id) => {
        calls.push({ name: "subscription", id });
        return data.subscriptions?.[id];
      },
    },
  };
}

test("an end to end run with mocked Stripe and database reports what is missing and writes nothing", async () => {
  const recent = ts("2026-11-20T10:00:00Z");
  const old = ts("2026-08-08T19:00:00Z");
  const tables = {
    accounts: [
      { id: "seller_1", stripeAccountId: "acct_1", deletedAt: null },
      { id: "seller_2", stripeAccountId: "acct_2", deletedAt: null },
    ],
    subscribers: [{ id: "pro_1", stripeSubscriptionId: "sub_1", stripeSubscriptionStatus: "active", accountType: "PRO", deletedAt: null }],
    users: [{ id: "pro_1", stripeSubscriptionId: "sub_1", stripeSubscriptionStatus: "active", accountType: "PRO", deletedAt: null }],
    sales: [sale({ id: "sale_old", paymentIntentId: "pi_recorded" })],
    disputes: [],
    payLinks: [{ id: "pl_1", sessionId: "cs_exp", status: "PENDING", discountCodeId: null, discountReleased: false }],
  };
  const client = sqlClient({ tables });
  const { api, calls } = stripeApi({
    events: {
      acct_1: [
        { id: "evt_paid", type: "checkout.session.completed", created: recent, data: { object: session({ id: "cs_new", payment_intent: "pi_new" }) } },
        { id: "evt_recorded", type: "checkout.session.completed", created: recent, data: { object: session({ id: "cs_rec", payment_intent: "pi_recorded" }) } },
        { id: "evt_exp", type: "checkout.session.expired", created: recent, data: { object: { id: "cs_exp", metadata: { guild_id: "g1" } } } },
        { id: "evt_too_old", type: "checkout.session.completed", created: old, data: { object: session({ id: "cs_old_evt" }) } },
      ],
      platform: [
        { id: "evt_sub", type: "customer.subscription.updated", created: recent, data: { object: { id: "sub_1", status: "active" } } },
      ],
    },
    sessions: {
      acct_1: [
        session({ id: "cs_new", payment_intent: "pi_new", created: recent }),
        session({ id: "cs_old", payment_intent: "pi_old", created: old }),
        session({ id: "cs_foreign", payment_intent: "pi_foreign", created: old, metadata: {} }),
      ],
    },
    refunds: {
      acct_1: [{ id: "re_1", status: "succeeded", created: old, charge: { id: "ch_r", payment_intent: "pi_recorded", refunded: true, amount: 1999, currency: "pln" } }],
    },
    disputes: {},
    intents: {
      "acct_1:pi_new": intent({ id: "pi_new" }),
      "acct_1:pi_old": intent({ id: "pi_old", latest_charge: { refunded: true } }),
    },
    subscriptions: { sub_1: { id: "sub_1", status: "active" } },
  });

  const report = await reconcile({
    api,
    client,
    since: new Date("2026-07-29T00:00:00Z"),
    until: NOW,
    now: NOW,
    applicationId: "ca_quickpay",
    mode: "live",
    restricted: true,
  });

  for (const sql of client.queries) {
    assert.match(sql, /^(BEGIN TRANSACTION .*READ ONLY|SHOW transaction_read_only|SET LOCAL statement_timeout = '60s'|SELECT .*|ROLLBACK)$/);
  }
  assert.equal(client.queries.filter((sql) => sql.startsWith("BEGIN")).length, client.queries.filter((sql) => sql === "ROLLBACK").length);

  const eventCalls = calls.filter((call) => call.name === "events");
  assert.deepEqual(eventCalls.map((call) => call.account), [null, "acct_1", "acct_2"]);
  assert.ok(eventCalls.every((call) => call.params.delivery_success === false && call.params.limit === 100));
  assert.deepEqual(eventCalls[0].params.types, PLATFORM_EVENTS);
  assert.deepEqual(eventCalls[1].params.types, CONNECT_EVENTS);
  assert.ok(eventCalls[0].params.created.gte > ts("2026-10-26T12:00:00Z"));
  assert.deepEqual(calls.filter((call) => call.name === "paymentIntent").map((call) => call.id).sort(), ["pi_new", "pi_old"]);

  const byEvent = Object.fromEntries(report.events.map((item) => [item.event, item.decision]));
  assert.deepEqual(byEvent, { evt_paid: RESEND, evt_recorded: RECORDED, evt_exp: RESEND, evt_sub: RECORDED });
  assert.deepEqual(report.gaps.map((item) => [item.object, item.decision]), [["cs_old", REVERSED], ["ch_r", NO_EVENT]]);
  assert.equal(report.accounts, 2);
  assert.deepEqual(report.warnings, []);

  const text = formatReport(report);
  assert.match(text, /Stripe mode: live \(restricted key\)/);
  assert.match(text, /lists events only for the last 30 days/);
  assert.match(text, /\| evt_paid \| checkout\.session\.completed \| acct_1 \|/);
  assert.match(text, /- RESEND: 2/);
  assert.match(text, /Nothing was written to the database or to Stripe\./);
  assert.ok(!/[\u2013\u2014]/.test(text));
});

test("a Stripe error on one account becomes a warning and the run continues", async () => {
  const client = sqlClient({ tables: { accounts: [{ id: "s1", stripeAccountId: "acct_gone" }, { id: "s2", stripeAccountId: "acct_ok" }] } });
  const { api } = stripeApi({});
  const failing = {
    ...api,
    listEvents: async (params, account) => {
      if (account === "acct_gone") throw Object.assign(new Error("no access"), { code: "account_invalid" });
      return api.listEvents(params, account);
    },
  };
  const report = await reconcile({ api: failing, client, since: new Date("2026-11-01T00:00:00Z"), until: NOW, now: NOW, mode: "test" });
  assert.deepEqual(report.warnings, ["events of acct_gone: account_invalid"]);
  assert.equal(report.accounts, 2);
  assert.match(formatReport(report), /application of a payment is not checked/);
});

const pgUrl = process.env.QUICKPAY_TEST_DATABASE_URL;

test("against Postgres the queries match the schema and the transaction rejects writes", { skip: !pgUrl ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database" : false }, async () => {
  const { isLocalDatabase } = await import("../src/lib/database-config.mjs");
  assert.ok(isLocalDatabase(new URL(pgUrl)), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  const { default: pg } = await import("pg");
  const { loadAccounts, loadFacts, loadSubscribers } = await import("../scripts/webhook-reconcile.mjs");
  const seed = new pg.Client({ connectionString: pgUrl });
  const reader = new pg.Client({ connectionString: pgUrl });
  await seed.connect();
  await reader.connect();
  const tag = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const userId = `user_rc${tag}`;
  const saleId = `sale_rc${tag}`;
  const pi = `pi_rc${tag}`;
  const linkId = `pl_rc${tag}`;
  try {
    await seed.query(
      `INSERT INTO "quicksystems"."users" ("id", "email", "stripeAccountId", "stripeSubscriptionId", "stripeSubscriptionStatus", "accountType", "updatedAt")
       VALUES ($1, $2, $3, $4, 'active', 'PRO', now())`,
      [userId, `${userId}@test.invalid`, `acct_rc${tag}`, `sub_rc${tag}`]
    );
    await seed.query(
      `INSERT INTO "quicksystems"."sales" ("id", "sellerId", "source", "itemName", "amount", "paymentIntentId", "delivered", "disputeId")
       VALUES ($1, $2, 'GUILD', 'Item', 19.99, $3, false, $4)`,
      [saleId, userId, pi, `dp_rc${tag}`]
    );
    await seed.query(
      `INSERT INTO "quicksystems"."sale_disputes" ("id", "saleId", "status") VALUES ($1, $2, 'needs_response')`,
      [`dp_rc${tag}`, saleId]
    );
    await seed.query(
      `INSERT INTO "quicksystems"."pay_links" ("id", "url", "sessionId", "expiresAt") VALUES ($1, 'https://checkout.invalid', $2, now())`,
      [linkId, `cs_rc${tag}`]
    );

    const loaded = await readOnly(reader, async (select) => ({
      accounts: await loadAccounts(select),
      subscribers: await loadSubscribers(select),
      facts: await loadFacts(select, {
        paymentIntents: [pi],
        disputes: [`dp_rc${tag}`],
        sessions: [`cs_rc${tag}`],
        users: [userId],
        subscriptions: [`sub_rc${tag}`],
      }),
    }));
    assert.ok(loaded.accounts.some((row) => row.account === `acct_rc${tag}` && row.userId === userId));
    assert.ok(loaded.subscribers.some((row) => row.id === userId && row.accountType === "PRO"));
    assert.equal(loaded.facts.sales.get(pi).sellerAccount, `acct_rc${tag}`);
    assert.equal(loaded.facts.sales.get(pi).delivered, false);
    assert.equal(loaded.facts.disputes.get(`dp_rc${tag}`).status, "needs_response");
    assert.equal(loaded.facts.payLinks.get(`cs_rc${tag}`).status, "PENDING");
    assert.equal(loaded.facts.usersBySubscription.get(`sub_rc${tag}`).id, userId);

    await assert.rejects(
      readOnly(reader, () => reader.query(`UPDATE "quicksystems"."sales" SET "delivered" = true WHERE "id" = $1`, [saleId])),
      (error) => error.code === "25006"
    );
    const { rows } = await seed.query(`SELECT "delivered" FROM "quicksystems"."sales" WHERE "id" = $1`, [saleId]);
    assert.equal(rows[0].delivered, false);
    const after = await reader.query("SELECT 1 AS ok");
    assert.equal(after.rows[0].ok, 1);
  } finally {
    try {
      await seed.query("BEGIN");
      await seed.query(`DELETE FROM "quicksystems"."pay_links" WHERE "id" = $1`, [linkId]);
      await seed.query(`DELETE FROM "quicksystems"."sale_disputes" WHERE "saleId" = $1`, [saleId]);
      await seed.query(`DELETE FROM "quicksystems"."sales" WHERE "id" = $1`, [saleId]);
      const { rows: [{ guarded }] } = await seed.query(
        `SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'users_block_delete' AND tgrelid = '"quicksystems"."users"'::regclass) AS "guarded"`
      );
      if (guarded) await seed.query(`ALTER TABLE "quicksystems"."users" DISABLE TRIGGER "users_block_delete"`);
      await seed.query(`DELETE FROM "quicksystems"."users" WHERE "id" = $1`, [userId]);
      if (guarded) await seed.query(`ALTER TABLE "quicksystems"."users" ENABLE TRIGGER "users_block_delete"`);
      await seed.query("COMMIT");
    } catch (error) {
      await seed.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      await seed.end();
      await reader.end();
    }
  }
});
