export const DAY_MS = 24 * 60 * 60 * 1000;
export const TREND_DAYS = 30;

export function periodWindows(now = Date.now(), days = TREND_DAYS) {
  const end = new Date(now);
  const start = new Date(end.getTime() - days * DAY_MS);
  const previousStart = new Date(start.getTime() - days * DAY_MS);
  return { previousStart, start, end };
}

export function trend(current, previous) {
  const now = Number(current) || 0;
  const before = Number(previous) || 0;
  if (now === before) return { direction: "flat", percent: 0 };
  if (before === 0) return { direction: "new", percent: null };
  const percent = Math.round((Math.abs(now - before) / Math.abs(before)) * 100);
  return { direction: now > before ? "up" : "down", percent };
}

export function trendLabel(value) {
  if (!value) return "";
  if (value.direction === "flat") return "No change";
  if (value.direction === "new") return "New";
  const sign = value.direction === "up" ? "+" : "-";
  return value.percent < 1 ? `${sign}<1%` : `${sign}${value.percent}%`;
}

export function moneyByCurrency(groups) {
  return (Array.isArray(groups) ? groups : [])
    .map((group) => ({
      currency: String(group.currency),
      amount: Number(group._sum?.amount ?? group.amount ?? 0),
      count: Number(group._count?._all ?? group.count ?? 0),
    }))
    .sort((a, b) => b.count - a.count || b.amount - a.amount || a.currency.localeCompare(b.currency));
}

export function comparePeriods(current, previous) {
  const now = moneyByCurrency(current);
  const before = new Map(moneyByCurrency(previous).map((line) => [line.currency, line]));
  const lines = now.map((line) => {
    const earlier = before.get(line.currency);
    before.delete(line.currency);
    return {
      ...line,
      previousAmount: earlier?.amount ?? 0,
      previousCount: earlier?.count ?? 0,
      trend: trend(line.amount, earlier?.amount ?? 0),
    };
  });
  for (const earlier of before.values()) {
    lines.push({
      currency: earlier.currency,
      amount: 0,
      count: 0,
      previousAmount: earlier.amount,
      previousCount: earlier.count,
      trend: trend(0, earlier.amount),
    });
  }
  return lines;
}

export const totalCount = (lines) => (Array.isArray(lines) ? lines : []).reduce((sum, line) => sum + (Number(line.count) || 0), 0);

const dayKey = (time) => new Date(time).toISOString().slice(0, 10);

export function dailyTotals(sales, { now = Date.now(), days = TREND_DAYS, currency = null } = {}) {
  const today = Date.parse(`${dayKey(now)}T00:00:00.000Z`);
  const buckets = [];
  const index = new Map();
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = dayKey(today - offset * DAY_MS);
    index.set(date, buckets.length);
    buckets.push({ date, amount: 0, count: 0 });
  }
  for (const sale of Array.isArray(sales) ? sales : []) {
    if (currency && sale.currency !== currency) continue;
    const at = new Date(sale.createdAt).getTime();
    if (!Number.isFinite(at)) continue;
    const slot = index.get(dayKey(at));
    if (slot === undefined) continue;
    buckets[slot].amount = Math.round((buckets[slot].amount + Number(sale.amount || 0)) * 100) / 100;
    buckets[slot].count += 1;
  }
  return buckets;
}

// The overview chart ranges. A plan opens those up to its analyticsDays (30 on Free, 90 on Pro, 365 on Network);
// sales, exports and all-time totals are never limited by plan, only how far back the chart reaches.
export const TREND_RANGES = [30, 90, 365];

/** The ranges a plan opens and the one to show: the request when the plan allows it, otherwise 30 days. */
export function trendRange(requested, allowedDays = TREND_DAYS) {
  const limit = Number(allowedDays) || TREND_DAYS;
  const ranges = TREND_RANGES.filter((days) => days <= limit);
  const wanted = Number(requested);
  return { days: ranges.includes(wanted) ? wanted : TREND_DAYS, ranges };
}

/** Chart bars for a range: one per day up to 90 days, one per week past that, the last bar ending today. */
export function trendBuckets(sales, { now = Date.now(), days = TREND_DAYS, currency = null } = {}) {
  const daily = dailyTotals(sales, { now, days, currency });
  if (days <= 90) return daily.map((day) => ({ ...day, span: 1 }));
  const weeks = [];
  for (let end = daily.length; end > 0; end -= 7) {
    const chunk = daily.slice(Math.max(0, end - 7), end);
    weeks.unshift({
      date: chunk[0].date,
      span: chunk.length,
      amount: Math.round(chunk.reduce((sum, day) => sum + day.amount, 0) * 100) / 100,
      count: chunk.reduce((sum, day) => sum + day.count, 0),
    });
  }
  return weeks;
}

export function barHeights(values, minPercent = 4) {
  const list = (Array.isArray(values) ? values : []).map((value) => Math.max(0, Number(value) || 0));
  const max = Math.max(0, ...list);
  if (max === 0) return list.map(() => 0);
  return list.map((value) => (value === 0 ? 0 : Math.max(minPercent, Math.round((value / max) * 1000) / 10)));
}

const relativeFormat = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const dayFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export function relativeTime(date, now = Date.now()) {
  const at = new Date(date);
  const seconds = Math.round((at.getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return "just now";
  if (abs < 3600) return relativeFormat.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return relativeFormat.format(Math.round(seconds / 3600), "hour");
  if (abs < 86400 * 30) return relativeFormat.format(Math.round(seconds / 86400), "day");
  return dayFormat.format(at);
}

export function initials(name) {
  return String(name ?? "")
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, "")[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function payoutState(status) {
  if (!status) return "loading";
  if (status.configured === false) return "unconfigured";
  if (status.ready) return "ready";
  if (status.pendingReview) return "review";
  if (status.connected) return "incomplete";
  return "disconnected";
}
