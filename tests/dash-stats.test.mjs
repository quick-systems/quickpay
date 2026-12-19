import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";

const stats = await loadModule("src/lib/dash-stats.js", {});
const NOW = Date.parse("2026-12-05T12:00:00.000Z");
const plain = (value) => JSON.parse(JSON.stringify(value));

test("period windows cover two equal back to back ranges", () => {
  const { previousStart, start, end } = stats.periodWindows(NOW, 30);
  assert.equal(end.toISOString(), "2026-12-05T12:00:00.000Z");
  assert.equal(start.toISOString(), "2026-11-05T12:00:00.000Z");
  assert.equal(previousStart.toISOString(), "2026-10-06T12:00:00.000Z");
});

test("trend compares against the previous period without inventing a percentage", () => {
  assert.deepEqual(plain(stats.trend(150, 100)), { direction: "up", percent: 50 });
  assert.deepEqual(plain(stats.trend(25, 100)), { direction: "down", percent: 75 });
  assert.deepEqual(plain(stats.trend(0, 0)), { direction: "flat", percent: 0 });
  assert.deepEqual(plain(stats.trend(40, 0)), { direction: "new", percent: null });
  assert.deepEqual(plain(stats.trend(0, 40)), { direction: "down", percent: 100 });
  assert.deepEqual(plain(stats.trend("12.50", "10")), { direction: "up", percent: 25 });
});

test("trend labels stay short and plain", () => {
  assert.equal(stats.trendLabel(stats.trend(150, 100)), "+50%");
  assert.equal(stats.trendLabel(stats.trend(90, 100)), "-10%");
  assert.equal(stats.trendLabel(stats.trend(1000.4, 1000)), "+<1%");
  assert.equal(stats.trendLabel(stats.trend(5, 5)), "No change");
  assert.equal(stats.trendLabel(stats.trend(5, 0)), "New");
  assert.equal(stats.trendLabel(null), "");
});

test("money is kept per currency and never summed across currencies", () => {
  const lines = stats.moneyByCurrency([
    { currency: "EUR", _sum: { amount: "10.00" }, _count: { _all: 1 } },
    { currency: "PLN", _sum: { amount: "610.97" }, _count: { _all: 12 } },
    { currency: "USD", _sum: { amount: null }, _count: { _all: 0 } },
  ]);
  assert.deepEqual(plain(lines), [
    { currency: "PLN", amount: 610.97, count: 12 },
    { currency: "EUR", amount: 10, count: 1 },
    { currency: "USD", amount: 0, count: 0 },
  ]);
  assert.equal(stats.totalCount(lines), 13);
  assert.equal(stats.totalCount(null), 0);
});

test("period comparison keeps currencies that only sold before", () => {
  const lines = stats.comparePeriods(
    [{ currency: "PLN", _sum: { amount: 300 }, _count: { _all: 3 } }],
    [
      { currency: "PLN", _sum: { amount: 200 }, _count: { _all: 4 } },
      { currency: "EUR", _sum: { amount: 50 }, _count: { _all: 1 } },
    ]
  );
  assert.deepEqual(plain(lines), [
    { currency: "PLN", amount: 300, count: 3, previousAmount: 200, previousCount: 4, trend: { direction: "up", percent: 50 } },
    { currency: "EUR", amount: 0, count: 0, previousAmount: 50, previousCount: 1, trend: { direction: "down", percent: 100 } },
  ]);
});

test("daily totals bucket by UTC day, skip other currencies and old sales", () => {
  const days = stats.dailyTotals(
    [
      { createdAt: new Date("2026-12-05T01:00:00Z"), amount: "10.10", currency: "PLN" },
      { createdAt: new Date("2026-12-05T23:00:00Z"), amount: "0.20", currency: "PLN" },
      { createdAt: new Date("2026-12-04T10:00:00Z"), amount: "5", currency: "EUR" },
      { createdAt: new Date("2026-12-03T10:00:00Z"), amount: "7", currency: "PLN" },
      { createdAt: new Date("2026-11-01T10:00:00Z"), amount: "99", currency: "PLN" },
      { createdAt: "not a date", amount: "1", currency: "PLN" },
    ],
    { now: NOW, days: 3, currency: "PLN" }
  );
  assert.deepEqual(plain(days), [
    { date: "2026-12-03", amount: 7, count: 1 },
    { date: "2026-12-04", amount: 0, count: 0 },
    { date: "2026-12-05", amount: 10.3, count: 2 },
  ]);
  assert.equal(stats.dailyTotals([], { now: NOW }).length, 30);
});

test("the chart range follows the plan: 30 days on Free, up to 90 on Pro and 365 on Network", () => {
  assert.deepEqual(plain(stats.trendRange(undefined, 30)), { days: 30, ranges: [30] });
  assert.deepEqual(plain(stats.trendRange("365", 30)), { days: 30, ranges: [30] });
  assert.deepEqual(plain(stats.trendRange("90", 90)), { days: 90, ranges: [30, 90] });
  assert.deepEqual(plain(stats.trendRange("365", 90)), { days: 30, ranges: [30, 90] });
  assert.deepEqual(plain(stats.trendRange("365", 365)), { days: 365, ranges: [30, 90, 365] });
  assert.deepEqual(plain(stats.trendRange("45", 365)), { days: 30, ranges: [30, 90, 365] });
  assert.deepEqual(plain(stats.trendRange("90", undefined)), { days: 30, ranges: [30] });
});

test("long ranges chart one bar per week, the last one ending today", () => {
  const sales = [
    { createdAt: new Date("2026-12-05T10:00:00Z"), amount: "4", currency: "PLN" },
    { createdAt: new Date("2026-11-30T10:00:00Z"), amount: "6", currency: "PLN" },
    { createdAt: new Date("2026-11-28T10:00:00Z"), amount: "9", currency: "PLN" },
    { createdAt: new Date("2026-11-28T10:00:00Z"), amount: "9", currency: "EUR" },
  ];
  const weeks = stats.trendBuckets(sales, { now: NOW, days: 365, currency: "PLN" });
  assert.equal(weeks.length, 53);
  assert.equal(weeks.reduce((sum, week) => sum + week.span, 0), 365);
  assert.deepEqual(plain(weeks.at(-1)), { date: "2026-11-29", span: 7, amount: 10, count: 2 });
  assert.deepEqual(plain(weeks.at(-2)), { date: "2026-11-22", span: 7, amount: 9, count: 1 });
  assert.equal(weeks[0].span, 1);
  const days = stats.trendBuckets(sales, { now: NOW, days: 90, currency: "PLN" });
  assert.equal(days.length, 90);
  assert.equal(days.at(-1).span, 1);
});

test("bar heights scale to the busiest day and keep small days visible", () => {
  assert.deepEqual(plain(stats.barHeights([0, 50, 100, 1])), [0, 50, 100, 4]);
  assert.deepEqual(plain(stats.barHeights([0, 0])), [0, 0]);
  assert.deepEqual(plain(stats.barHeights([-5, "10", null])), [0, 100, 0]);
  assert.deepEqual(plain(stats.barHeights([])), []);
});

test("relative time reads naturally and falls back to a date", () => {
  assert.equal(stats.relativeTime(new Date(NOW - 20 * 1000), NOW), "just now");
  assert.equal(stats.relativeTime(new Date(NOW - 5 * 60 * 1000), NOW), "5 minutes ago");
  assert.equal(stats.relativeTime(new Date(NOW - 3 * 3600 * 1000), NOW), "3 hours ago");
  assert.equal(stats.relativeTime(new Date(NOW - 86400 * 1000), NOW), "yesterday");
  assert.equal(stats.relativeTime(new Date("2026-09-01T10:00:00Z"), NOW), "1 Sept 2026");
});

test("initials use the first letters of the first two words", () => {
  assert.equal(stats.initials("Pixel Forge"), "PF");
  assert.equal(stats.initials("  night owls club "), "NO");
  assert.equal(stats.initials("[EU] Pixel"), "EP");
  assert.equal(stats.initials(""), "");
});

test("payout state reads the Stripe status without guessing on missing data", () => {
  assert.equal(stats.payoutState(null), "loading");
  assert.equal(stats.payoutState({ configured: false, connected: false }), "unconfigured");
  assert.equal(stats.payoutState({ configured: true, connected: false }), "disconnected");
  assert.equal(stats.payoutState({ configured: true, connected: true, ready: false }), "incomplete");
  assert.equal(stats.payoutState({ configured: true, connected: true, pendingReview: true }), "review");
  assert.equal(stats.payoutState({ configured: true, connected: true, ready: true, pendingReview: true }), "ready");
});
