import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const nbp = await loadModule("src/lib/nbp.js", {}, { Intl, Math, JSON, URL, Date, Promise, Map, Set, AbortSignal });
const income = await loadModule("src/lib/income.js", { "@/lib/nbp": nbp }, { Intl, Math, JSON, URL, Date, BigInt });
const plain = (value) => JSON.parse(JSON.stringify(value));

const at = (iso) => Math.floor(new Date(iso).getTime() / 1000);

function nbpServer(rates = {}, { failWith = null } = {}) {
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url.replace(nbp.NBP_API, ""));
    if (failWith) throw failWith;
    const single = /\/a\/([a-z]+)\/(\d{4}-\d{2}-\d{2})\/\?format=json$/.exec(url);
    const range = /\/a\/([a-z]+)\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})\/\?format=json$/.exec(url);
    const rows = Object.entries(rates)
      .map(([key, mid]) => {
        const [code, day] = key.split(":");
        return { code, day, mid };
      })
      .filter((row) =>
        single
          ? row.code === single[1].toUpperCase() && row.day === single[2]
          : row.code === range[1].toUpperCase() && row.day >= range[2] && row.day <= range[3]
      )
      .sort((a, b) => a.day.localeCompare(b.day));
    if (!rows.length) return { status: 404, ok: false, json: async () => ({}) };
    return {
      status: 200,
      ok: true,
      json: async () => ({
        table: "A",
        code: rows[0].code,
        rates: rows.map((row, index) => ({ no: `${200 + index}/A/NBP/${row.day.slice(0, 4)}`, effectiveDate: row.day, mid: row.mid })),
      }),
    };
  };
  return { fetcher, calls };
}

test("the business day before skips weekends", () => {
  assert.equal(nbp.businessDayBefore("2026-12-14"), "2026-12-11");
  assert.equal(nbp.businessDayBefore("2026-12-13"), "2026-12-11");
  assert.equal(nbp.businessDayBefore("2026-12-11"), "2026-12-10");
});

test("the business day before skips Polish public holidays", () => {
  assert.equal(nbp.businessDayBefore("2026-01-07"), "2026-01-05", "Epiphany");
  assert.equal(nbp.businessDayBefore("2026-04-07"), "2026-04-03", "Easter Monday and the weekend");
  assert.equal(nbp.businessDayBefore("2026-06-05"), "2026-06-03", "Corpus Christi");
  assert.equal(nbp.businessDayBefore("2026-05-04"), "2026-04-30", "1 May and the weekend");
  assert.equal(nbp.businessDayBefore("2026-11-12"), "2026-11-10", "Independence Day");
  assert.equal(nbp.businessDayBefore("2027-01-04"), "2026-12-31", "New Year");
  assert.equal(nbp.businessDayBefore("2025-12-29"), "2025-12-23", "Christmas Eve is a holiday from 2025");
  assert.equal(nbp.businessDayBefore("2024-12-27"), "2024-12-24", "but not before");
});

test("a rate is the table A average from the last business day before the income day", async () => {
  nbp.clearNbpCache();
  const server = nbpServer({ "EUR:2026-12-11": 4.4788 });
  const rate = await nbp.nbpRate("eur", "2026-12-14", { fetcher: server.fetcher });
  assert.deepEqual(plain(rate), { rate: "4.4788", table: "200/A/NBP/2026", date: "2026-12-11" });
  assert.deepEqual(server.calls, ["/a/eur/2026-12-11/?format=json"], "weekend days are never asked for");

  await nbp.nbpRate("EUR", "2026-12-13", { fetcher: server.fetcher });
  assert.equal(server.calls.length, 1, "the published rate is remembered");
});

test("a 404 from NBP steps back to the business day before", async () => {
  nbp.clearNbpCache();
  const server = nbpServer({ "USD:2026-12-09": 3.61 });
  const rate = await nbp.nbpRate("USD", "2026-12-11", { fetcher: server.fetcher });
  assert.equal(rate.date, "2026-12-09");
  assert.equal(rate.rate, "3.6100", "shown with the four decimals NBP publishes");
  assert.deepEqual(server.calls, ["/a/usd/2026-12-10/?format=json", "/a/usd/2026-12-09/?format=json"]);

  await nbp.nbpRate("USD", "2026-12-11", { fetcher: server.fetcher });
  assert.equal(server.calls.length, 2, "the day without a table is remembered too");
});

test("an NBP outage fails clearly and pauses further requests", async () => {
  nbp.clearNbpCache();
  const down = nbpServer({}, { failWith: new Error("ECONNRESET") });
  await assert.rejects(nbp.nbpRate("EUR", "2026-12-14", { fetcher: down.fetcher }), { name: "NbpUnavailableError" });
  await assert.rejects(nbp.nbpRate("GBP", "2026-12-14", { fetcher: down.fetcher }), { name: "NbpUnavailableError", message: /ECONNRESET/ });
  assert.equal(down.calls.length, 1);
  nbp.clearNbpCache();
});

test("a currency NBP never publishes ends after a bounded number of steps", async () => {
  nbp.clearNbpCache();
  const server = nbpServer({});
  await assert.rejects(nbp.nbpRate("XYZ", "2026-12-14", { fetcher: server.fetcher, maxSteps: 3 }), /no XYZ rate/);
  assert.equal(server.calls.length, 3);
});

test("prefetching a range answers the day by day lookups", async () => {
  nbp.clearNbpCache();
  const server = nbpServer({ "EUR:2026-12-09": 4.47, "EUR:2026-12-11": 4.4788 });
  await nbp.prefetchRates("EUR", "2026-12-01", "2026-12-11", { fetcher: server.fetcher });
  assert.deepEqual(server.calls, ["/a/eur/2026-12-01/2026-12-11/?format=json"]);
  assert.equal((await nbp.nbpRate("EUR", "2026-12-11", { fetcher: server.fetcher })).date, "2026-12-09");
  assert.equal((await nbp.nbpRate("EUR", "2026-12-14", { fetcher: server.fetcher })).date, "2026-12-11");
  assert.equal(server.calls.length, 1);
});

test("conversion is exact and rounds half away from zero to grosze", () => {
  assert.equal(income.toGrosze(1234, "EUR", "4.4788"), 5527, "12.34 EUR = 55.268392 PLN");
  assert.equal(income.toGrosze(25, "USD", "4.1"), 103, "0.25 x 4.1 = 1.025");
  assert.equal(income.toGrosze(-25, "USD", "4.1"), -103);
  assert.equal(income.toGrosze(67, "USD", "1.5"), 101, "1.005 where floating point gives 1.00499");
  assert.equal(income.toGrosze(1000, "JPY", "0.025636"), 2564, "JPY has no minor unit");
  assert.equal(income.toGrosze(4900, "PLN", null), 4900);
});

test("the income day and quarter follow Warsaw time", () => {
  const fee = (iso) => income.feeEntry({ id: "fee_1", amount: 100, currency: "eur", created: at(iso) });
  assert.equal(fee("2026-03-31T21:59:59Z").day, "2026-03-31");
  assert.equal(income.quarterOfDay(fee("2026-03-31T21:59:59Z").day), "2026-Q1");
  assert.equal(fee("2026-03-31T22:30:00Z").day, "2026-04-01");
  assert.equal(income.quarterOfDay(fee("2026-03-31T22:30:00Z").day), "2026-Q2");
  assert.equal(income.quarterOfDay(fee("2026-12-31T23:30:00Z").day), "2027-Q1");
  assert.equal(income.quarterOfDay(fee("2025-12-31T23:30:00Z").day), "2026-Q1");

  const q4 = income.parsePeriod("2026-Q4");
  assert.equal(q4.from, "2026-10-01");
  assert.equal(q4.to, "2026-12-31");
  assert.deepEqual(plain(q4.months), ["2026-10", "2026-11", "2026-12"]);
  assert.equal(income.parsePeriod("2026-02").to, "2026-02-28");
  assert.equal(income.parsePeriod("2026-13"), null);
  assert.equal(income.parsePeriod("2026-Q5"), null);
});

test("the quarterly limit is 225% of the minimum wage", () => {
  const limit = income.quarterlyLimit(2026, {});
  assert.equal(limit.grosze, 1081350);
  assert.equal(limit.source, "Dz.U. 2025 poz. 1242");
  assert.equal(income.quarterlyLimit(2027, {}).grosze, 1113750);
  assert.equal(income.quarterlyLimit(2028, {}), null);
  assert.equal(income.quarterlyLimit(2028, { MINIMUM_WAGE_2028: "5100" }).grosze, 1147500);
  assert.equal(income.quarterlyLimit(2025, {}), null, "the 2025 limit was monthly");

  assert.equal(income.limitLevel(864999, 1081350), "ok");
  assert.equal(income.limitLevel(865080, 1081350), "warning");
  assert.equal(income.limitLevel(1081350, 1081350), "reached");
  assert.equal(income.limitLevel(1081351, 1081350), "over");
});

function priced(entry, grosze) {
  return { ...entry, grosze };
}

test("refunds and credit notes lower the totals", () => {
  const q4 = income.parsePeriod("2026-Q4");
  const limit = income.quarterlyLimit(2026, {});
  const fee = income.feeEntry({ id: "fee_a", amount: 50000, currency: "pln", created: at("2026-10-05T10:00:00Z") });
  const refund = income.feeRefundEntry({ id: "fr_a", amount: 20000, currency: "pln", fee: "fee_a", created: at("2026-11-02T10:00:00Z") });
  const note = income.creditNoteEntry({
    id: "cn_a",
    number: "QS-0001-CN-01",
    status: "issued",
    currency: "pln",
    post_payment_amount: 4900,
    created: at("2026-11-03T10:00:00Z"),
    effective_at: null,
    invoice: { id: "in_a", number: "QS-0001", metadata: {}, lines: { data: [{ pricing: { price_details: { product: "quicksystems_pro" } } }] } },
  });
  assert.equal(refund.minor, -20000);
  assert.equal(note.minor, -4900);
  assert.equal(note.app, "both");

  const entries = [fee, refund, note].map((item) => priced(item, item.minor));
  const summary = income.summarize(entries, q4, limit);
  assert.equal(summary.quarter.income, 50000);
  assert.equal(summary.quarter.deductions, -24900);
  assert.equal(summary.quarter.net, 25100);
  assert.deepEqual(plain(summary.months.map((month) => month.net)), [50000, -24900, 0]);
  assert.equal(summary.level, "ok");
});

test("crossing the limit is dated and flagged", () => {
  const q4 = income.parsePeriod("2026-Q4");
  const limit = income.quarterlyLimit(2026, {});
  const fees = [
    ["fee_1", "2026-10-10T10:00:00Z", 900000],
    ["fee_2", "2026-11-20T10:00:00Z", 200000],
  ].map(([id, iso, amount]) => priced(income.feeEntry({ id, amount, currency: "pln", created: at(iso) }), amount));
  const early = income.summarize(fees.slice(0, 1), q4, limit);
  assert.equal(early.level, "warning");
  assert.equal(early.crossedOn, null);
  const late = income.summarize(fees, q4, limit);
  assert.equal(late.level, "over");
  assert.equal(late.crossedOn, "2026-11-20");
});

test("platform fee documents and their credit notes never count twice", () => {
  const feeDocument = {
    id: "in_fees",
    status: "paid",
    total: 1500,
    currency: "eur",
    metadata: { quicksystems_kind: "platform_fees" },
    status_transitions: { finalized_at: at("2026-11-02T06:00:00Z"), paid_at: at("2026-11-02T06:00:00Z") },
  };
  assert.equal(income.invoiceEntry(feeDocument), null);
  assert.equal(income.creditNoteEntry({ id: "cn_fees", status: "issued", currency: "eur", post_payment_amount: 100, created: 1, invoice: feeDocument }), null);
});

test("a plan invoice is dated when issued or paid, whichever came first, net of pre-payment credit", () => {
  const entry = income.invoiceEntry({
    id: "in_plan",
    number: "QS-0002",
    status: "paid",
    total: 1200,
    pre_payment_credit_notes_amount: 200,
    currency: "eur",
    created: at("2026-09-30T20:00:00Z"),
    metadata: {},
    parent: { subscription_details: { metadata: { app: "quickshop" } } },
    lines: { data: [{ pricing: { price_details: { product: "legacy_pro" } } }] },
    status_transitions: { finalized_at: at("2026-09-30T21:00:00Z"), paid_at: at("2026-10-03T09:00:00Z") },
  });
  assert.equal(entry.minor, 1000);
  assert.equal(entry.day, "2026-09-30");
  assert.equal(entry.app, "quickshop");
  assert.equal(income.invoiceEntry({ id: "in_open", status: "open", total: 100 }), null);
  assert.equal(income.creditNoteEntry({ id: "cn_void", status: "void", post_payment_amount: 100 }), null);
});

test("the CSV is ready for the uproszczona ewidencja sprzedaży", () => {
  const m11 = income.parsePeriod("2026-11");
  const fee = income.feeEntry({ id: "fee_x", amount: 1234, currency: "eur", created: at("2026-11-16T09:00:00Z") });
  fee.rate = { rate: "4.4788", table: "221/A/NBP/2026", date: "2026-11-13" };
  fee.grosze = 5527;
  const refund = income.feeRefundEntry({ id: "fr_x", amount: 500, currency: "pln", fee: "fee_x", created: at("2026-11-20T09:00:00Z") });
  refund.grosze = -500;
  const outside = priced(income.feeEntry({ id: "fee_y", amount: 100, currency: "pln", created: at("2026-12-01T09:00:00Z") }), 100);
  const csv = income.ewidencjaCsv([outside, refund, fee], m11);
  const lines = csv.replace(/^﻿/, "").trim().split("\r\n");
  assert.equal(lines.length, 3);
  assert.equal(lines[0], income.CSV_HEADER.join(";"));
  assert.equal(lines[1], '1;2026-11-16;"fee_x";"Opłata platformy, quickpay i quickshop";12,34;EUR;4,4788;"221/A/NBP/2026";2026-11-13;55,27;55,27');
  assert.equal(lines[2], '2;2026-11-20;"fr_x";"Zwrot opłaty platformy, quickpay i quickshop, do fee_x";-5,00;PLN;;;;-5,00;50,27');
});

test("money is formatted plainly", () => {
  assert.equal(income.formatPln(1081350), "10,813.50 PLN");
  assert.equal(income.formatPln(-500), "-5.00 PLN");
  assert.equal(income.formatOriginal(1234, "EUR"), "12.34 EUR");
  assert.equal(income.formatOriginal(1000, "JPY"), "1,000 JPY");
});

function iterable(rows) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const row of rows) yield row;
    },
  };
}

test("the quarter loads from Stripe without writing, with fee refunds and credit notes as deductions", async () => {
  const calls = [];
  const stripe = {
    applicationFees: {
      list: (params) => (calls.push(["applicationFees.list", params]), iterable([
        {
          id: "fee_q",
          amount: 1000,
          currency: "eur",
          created: at("2026-10-14T10:00:00Z"),
          charge: { id: "ch_q", payment_intent: "pi_q" },
          refunds: { data: [{ id: "fr_q", object: "fee_refund", amount: 400, currency: "eur", fee: "fee_q", created: at("2026-10-20T10:00:00Z") }] },
        },
      ])),
      retrieve: async (id) => (calls.push(["applicationFees.retrieve", id]), { id, charge: { id: "ch_old", payment_intent: "pi_old" } }),
    },
    balanceTransactions: {
      list: (params) => (calls.push(["balanceTransactions.list", params]), iterable([
        { id: "txn_1", source: { id: "fr_q", object: "fee_refund", amount: 400, currency: "eur", fee: "fee_q", created: at("2026-10-20T10:00:00Z") } },
        { id: "txn_2", source: { id: "fr_old", object: "fee_refund", amount: 300, currency: "pln", fee: "fee_old", created: at("2026-11-02T10:00:00Z") } },
      ])),
    },
    invoices: {
      list: (params) => (calls.push(["invoices.list", params]), iterable([
        {
          id: "in_q",
          number: "QS-0101",
          status: "paid",
          total: 4900,
          currency: "pln",
          created: at("2026-11-01T08:00:00Z"),
          metadata: {},
          lines: { data: [{ pricing: { price_details: { product: "quicksystems_pro" } } }] },
          status_transitions: { finalized_at: at("2026-11-01T09:00:00Z"), paid_at: at("2026-11-01T09:00:05Z") },
        },
        {
          id: "in_sep",
          status: "paid",
          total: 4900,
          currency: "pln",
          created: at("2026-09-01T08:00:00Z"),
          metadata: {},
          status_transitions: { finalized_at: at("2026-09-01T09:00:00Z"), paid_at: at("2026-09-01T09:00:00Z") },
        },
      ])),
    },
    creditNotes: {
      list: (params) => (calls.push(["creditNotes.list", params]), iterable([
        {
          id: "cn_q",
          number: "QS-0101-CN-01",
          status: "issued",
          currency: "pln",
          post_payment_amount: 4900,
          created: at("2026-11-05T10:00:00Z"),
          invoice: { id: "in_q", number: "QS-0101", metadata: {}, lines: { data: [{ pricing: { price_details: { product: "quicksystems_pro" } } }] } },
        },
      ])),
    },
  };
  const incomeData = await loadModule(
    "src/lib/income-data.js",
    {
      "@/lib/nbp": nbp,
      "@/lib/income": income,
      "@/lib/platform-fees": { appsByPayment: async () => new Map() },
      "@/lib/prisma": { prisma: {} },
      "@/lib/stripe": { getStripe: () => stripe },
    },
    { Intl, Math, JSON, URL, Date, Promise, Map, Set }
  );
  const lookups = [];
  const result = await incomeData.loadIncome({
    quarter: "2026-Q4",
    stripe,
    appsByPayment: async (db, ids) => new Map(ids.map((id) => [id, id === "pi_q" ? "quickshop" : "quickpay"])),
    now: new Date("2026-12-13T12:00:00Z").getTime(),
    env: {},
    rates: {
      prefetch: async () => {},
      lookup: async (currency, day) => (lookups.push(`${currency}:${day}`), { rate: "4.5", table: "199/A/NBP/2026", date: nbp.businessDayBefore(day) }),
    },
  });

  assert.ok(calls.every(([name]) => /\.(list|retrieve)$/.test(name)), "only reads");
  assert.deepEqual(plain(result.entries.map((item) => [item.id, item.kind, item.app, item.grosze])), [
    ["fee_q", "platform_fee", "quickshop", 4500],
    ["fr_q", "fee_refund", "quickshop", -1800],
    ["in_q", "subscription", "both", 4900],
    ["fr_old", "fee_refund", "quickpay", -300],
    ["cn_q", "credit_note", "both", -4900],
  ]);
  assert.deepEqual(plain(lookups.sort()), ["EUR:2026-10-14", "EUR:2026-10-20"]);
  assert.equal(result.summary.quarter.net, 4500 - 1800 + 4900 - 300 - 4900);
  assert.equal(result.summary.quarter.deductions, -1800 - 300 - 4900);
  assert.equal(result.problems.length, 0);
});

test("entries without an NBP rate are counted as missing, not as zero", async () => {
  const incomeData = await loadModule(
    "src/lib/income-data.js",
    {
      "@/lib/nbp": nbp,
      "@/lib/income": income,
      "@/lib/platform-fees": { appsByPayment: async () => new Map() },
      "@/lib/prisma": { prisma: {} },
      "@/lib/stripe": { getStripe: () => null },
    },
    { Intl, Math, JSON, URL, Date, Promise, Map, Set }
  );
  const entries = [
    income.feeEntry({ id: "fee_eur", amount: 100, currency: "eur", created: at("2026-11-16T09:00:00Z") }),
    income.feeEntry({ id: "fee_pln", amount: 100, currency: "pln", created: at("2026-11-16T09:00:00Z") }),
  ];
  const { problems } = await incomeData.convert(entries, {
    now: new Date("2026-12-13T12:00:00Z").getTime(),
    prefetch: async () => {},
    lookup: async () => {
      throw new nbp.NbpUnavailableError("NBP answered 503");
    },
  });
  assert.deepEqual(plain(problems), ["NBP answered 503"]);
  assert.equal(entries[0].grosze, null);
  assert.equal(entries[1].grosze, 100);
  const summary = income.summarize(entries, income.parsePeriod("2026-Q4"), income.quarterlyLimit(2026, {}));
  assert.equal(summary.quarter.missing, 1);
  assert.equal(summary.quarter.net, 100);
});
