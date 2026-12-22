import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const report = await loadModule("src/lib/affiliate-report.js", {});
const affiliates = await loadModule("src/lib/affiliates.js", {});

const AFFILIATES = [
  { id: "aff_mia", name: "Mia", code: "MIA" },
  { id: "aff_leo", name: "Leo", code: "LEO" },
  { id: "aff_new", name: "New", code: "NEW" },
];
const sale = (affiliateId, source, createdAt, extra = {}) => ({
  affiliateId,
  source,
  createdAt: new Date(createdAt),
  currency: "EUR",
  amountMinor: 1000,
  refundedMinor: 0,
  reversed: false,
  commissionPercent: 10,
  ...extra,
});

test("tracked visits, attributed sales and confirmed commission stay separate", () => {
  const referrals = [
    sale("aff_mia", "link", "2026-12-20T10:00:00Z"),
    sale("aff_mia", "link", "2026-12-21T10:00:00Z", { refundedMinor: 400 }),
    sale("aff_mia", "code", "2026-12-21T11:00:00Z", { reversed: true }),
    // Before visits were counted: attributed, but not part of the conversion rate.
    sale("aff_leo", "link", "2026-12-10T10:00:00Z"),
  ];
  const visits = [
    { affiliateId: "aff_mia", day: new Date("2026-12-20"), visits: 8 },
    { affiliateId: "aff_mia", day: new Date("2026-12-21"), visits: 2 },
  ];
  const payouts = [{ affiliateId: "aff_mia", currency: "EUR", amountMinor: 100 }];
  const { rows, totals } = report.affiliateReport({ affiliates: AFFILIATES, referrals, payouts, visits, trackedSince: "2026-12-19", now: Date.parse("2026-12-22T12:00:00Z") });
  const mia = plain(rows.find((row) => row.affiliate.id === "aff_mia"));
  assert.equal(mia.visits, 10);
  assert.equal(mia.sales, 3);
  assert.equal(mia.linkSales, 2);
  assert.equal(mia.codeSales, 1);
  assert.equal(mia.conversion, 0.2, "2 link sales out of 10 tracked visits; the code sale is not a visit");
  // Inside the default 14 day hold all of Mia's commission is pending; the reversed sale and the refunded part are not.
  assert.deepEqual(mia.money, [{ currency: "EUR", grossMinor: 3000, netMinor: 1600, commissionMinor: 160, payoutsMinor: 100, pendingMinor: 160, approvedMinor: 0, reversedMinor: 140 }]);

  const leo = plain(rows.find((row) => row.affiliate.id === "aff_leo"));
  assert.equal(leo.visits, 0);
  assert.equal(leo.conversion, null, "no tracked visits means no rate, never an estimate");
  const fresh = plain(rows.find((row) => row.affiliate.id === "aff_new"));
  assert.equal(fresh.sales, 0);
  assert.equal(fresh.conversion, null);

  assert.equal(totals.sales, 4);
  assert.equal(totals.visits, 10);
  assert.equal(totals.conversion, 0.2);
  assert.equal(plain(totals.money)[0].commissionMinor, affiliates.commissionMinor(referrals[0]) + affiliates.commissionMinor(referrals[1]) + 100);
});

test("the report CSV has one row per affiliate and currency, with formulas neutralised", () => {
  const built = report.affiliateReport({
    affiliates: [{ id: "aff_x", name: "=HYPERLINK(\"x\")", code: "X" }, ...AFFILIATES.slice(2)],
    referrals: [sale("aff_x", "link", "2026-12-20T10:00:00Z"), sale("aff_x", "code", "2026-12-20T11:00:00Z", { currency: "PLN" })],
    payouts: [],
    visits: [],
    trackedSince: "2026-12-19",
  });
  const csv = affiliates.toCsv(report.REPORT_CSV_HEADER, report.reportCsvRows(built, affiliates.majorText));
  const lines = csv.split("\n");
  assert.equal(lines.length, 1 + 2 + 1, "header, two currencies for one affiliate, one empty affiliate");
  assert.match(lines[1], /^"'=HYPERLINK/);
  assert.match(lines[1], /"2","1","1",""/, "no visits tracked: the rate is left empty");
});

test("a referral link visit counts once per visitor network, affiliate and day, without storing the address", async () => {
  const seen = new Set();
  const writes = [];
  const lib = await loadModule("src/lib/affiliate-visits.js", {
    "node:crypto": crypto,
    "@/lib/prisma": { prisma: {} },
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }), networkKey: (client) => client },
  });
  const limit = async (key) => {
    const first = !seen.has(key);
    seen.add(key);
    return { ok: first };
  };
  const db = { $executeRaw: async (strings, ...values) => writes.push(values) };
  const visit = (client, affiliateId = "aff_mia", now = new Date("2026-12-20T10:00:00Z")) => lib.countAffiliateVisit({ affiliateId, sellerId: "seller", client, now, db, limit });
  assert.equal(await visit("203.0.113.7"), true);
  assert.equal(await visit("203.0.113.7"), false, "a reload or a second button does not count again");
  assert.equal(await visit("203.0.113.8"), true);
  assert.equal(await visit("203.0.113.7", "aff_leo"), true);
  assert.equal(await visit("203.0.113.7", "aff_mia", new Date("2026-12-21T10:00:00Z")), true);
  assert.equal(await visit("unknown"), false);
  assert.equal(writes.length, 4);
  for (const key of seen) assert.ok(!key.includes("203.0.113"), "only a hash reaches the rate-limit table");
  assert.deepEqual(writes[0], ["aff_mia", "2026-12-20", "seller"]);
});

test("one IPv6 /48 counts at most a few visits a day for an affiliate, however many /64 networks it uses", async () => {
  const counts = new Map();
  const writes = [];
  const lib = await loadModule("src/lib/affiliate-visits.js", {
    "node:crypto": crypto,
    "@/lib/prisma": { prisma: {} },
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }), networkKey: (client) => client.replace(/^(\w+:\w+:\w+):\w+::\/64$/, "$1::/48") },
  });
  const limit = async (key, { limit: max }) => {
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return { ok: counts.get(key) <= max };
  };
  const db = { $executeRaw: async (strings, ...values) => writes.push(values) };
  let counted = 0;
  for (let sub = 0; sub < 500; sub += 1) {
    if (await lib.countAffiliateVisit({ affiliateId: "aff_mia", sellerId: "seller", client: `2001:db8:7:${sub.toString(16)}::/64`, db, limit })) counted += 1;
  }
  assert.equal(counted, lib.NETWORK_VISITS_PER_DAY);
  assert.equal(await lib.countAffiliateVisit({ affiliateId: "aff_mia", sellerId: "seller", client: "2001:db8:8:1::/64", db, limit }), true, "another /48 still counts");
  assert.equal(await lib.countAffiliateVisit({ affiliateId: "aff_mia", sellerId: "seller", client: "203.0.113.9", db, limit }), true);
  for (const key of counts.keys()) assert.ok(!key.includes("2001:db8"), "only hashes reach the rate-limit table");
});

test("pricing and plan cards show the same quickpay limits the server enforces", async () => {
  const features = await loadModule("src/lib/plan-features.js", {});
  const view = await loadModule("src/lib/plan-view.js", {}, { Intl, Math, JSON, URL });
  const cards = view.planCards();
  for (const card of cards) {
    const limits = features.quickpayLimits(card.id);
    assert.equal(card.limits.teamMembers, limits.teamMembers);
    assert.equal(card.limits.exportSchedules, limits.exportSchedules);
    assert.equal(card.limits.webhookHistoryDays, limits.webhookHistoryDays);
    assert.equal(card.limits.checkoutIdentity, limits.checkoutIdentity);
  }
  assert.match(cards[1].quickpay, /3 team members/);
  assert.match(cards[2].quickpay, /15 team members/);
  assert.doesNotMatch(cards[0].quickpay, /team member|scheduled export|logo/);
  // Prices and fees come from the shared catalog unchanged.
  const plans = await loadModule("src/lib/plans.js", {}, { Intl, Math, JSON });
  const catalog = plans.planCatalog();
  assert.deepEqual(plain(cards.map((card) => [card.feePercent, card.prices])), plain(["BASIC", "PRO", "NETWORK"].map((id) => [catalog[id].feePercent, catalog[id].prices])));
  // A grant gives the granted plan's limits.
  assert.equal(features.quickpayLimits({ accountType: "BASIC", grantedPlan: "PRO", grantedPlanUntil: null }).teamMembers, 3);
  assert.equal(features.quickpayLimits({ accountType: "BASIC", grantedPlan: "PRO", grantedPlanUntil: new Date("2020-01-01") }).teamMembers, 0, "an ended grant gives nothing");
});
