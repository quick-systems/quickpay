import { DEFAULT_HOLD_DAYS, commissionMinor, commissionState, grossCommissionMinor } from "@/lib/affiliates";
import { fraudSignals } from "@/lib/affiliate-fraud";

// Affiliate reporting from recorded data only. Four kinds of number, kept apart:
//   tracked:    link visits quickpay counted (from the day counting started, never estimated before it)
//   attributed: referred sales and their amount when the buyer paid
//   confirmed:  what remains after refunds and lost disputes, and the commission on it
//   recorded:   payouts the seller marked as paid (quickpay does not move this money)
// Commission is also split by state (pending inside the hold, approved, reversed), see commissionState.
// Conversion is link sales divided by link visits, and only where both were tracked on the same days.

const day = (value) => new Date(value).toISOString().slice(0, 10);

function blank() {
  return { visits: 0, trackedLinkSales: 0, linkSales: 0, codeSales: 0, sales: 0, refunded: 0, flagged: 0, money: new Map() };
}

function moneyLine(entry, currency) {
  if (!entry.money.has(currency)) {
    entry.money.set(currency, { currency, grossMinor: 0, netMinor: 0, commissionMinor: 0, payoutsMinor: 0, pendingMinor: 0, approvedMinor: 0, reversedMinor: 0 });
  }
  return entry.money.get(currency);
}

export function conversionRate(linkSales, visits) {
  if (!visits || visits <= 0) return null;
  return linkSales / visits;
}

/**
 * Builds the report for one period. `referrals`, `payouts` and `visits` must already be limited to the
 * period (and to one affiliate when filtering). `trackedSince` is the first day visits were counted.
 */
export function affiliateReport({ affiliates, referrals, payouts, visits, trackedSince, holdDays = DEFAULT_HOLD_DAYS, now = Date.now() }) {
  const rows = new Map(affiliates.map((affiliate) => [affiliate.id, { affiliate, ...blank() }]));
  const totals = blank();
  const row = (id) => rows.get(id) ?? null;

  for (const visit of visits) {
    const entry = row(visit.affiliateId);
    const count = Number(visit.visits) || 0;
    if (entry) entry.visits += count;
    totals.visits += count;
  }
  for (const referral of referrals) {
    const entry = row(referral.affiliateId);
    const tracked = referral.source === "link" && day(referral.createdAt) >= trackedSince;
    const state = commissionState(referral, { holdDays, now });
    const commission = commissionMinor(referral);
    const lost = referral.reversed || Number(referral.amountMinor) - Number(referral.refundedMinor ?? 0) <= 0;
    for (const target of entry ? [entry, totals] : [totals]) {
      target.sales += 1;
      if (lost) target.refunded += 1;
      if (referral.flag) target.flagged += 1;
      if (referral.source === "link") target.linkSales += 1;
      else target.codeSales += 1;
      if (tracked) target.trackedLinkSales += 1;
      const line = moneyLine(target, referral.currency);
      line.grossMinor += Number(referral.amountMinor) || 0;
      line.netMinor += referral.reversed ? 0 : Math.max(0, Number(referral.amountMinor) - Number(referral.refundedMinor ?? 0));
      line.commissionMinor += commission;
      line.reversedMinor += Math.max(0, grossCommissionMinor(referral) - commission);
      if (state === "pending") line.pendingMinor += commission;
      if (state === "approved") line.approvedMinor += commission;
    }
  }
  for (const payout of payouts) {
    const entry = row(payout.affiliateId);
    for (const target of entry ? [entry, totals] : [totals]) moneyLine(target, payout.currency).payoutsMinor += Number(payout.amountMinor) || 0;
  }

  const finish = (entry) => ({
    ...entry,
    conversion: conversionRate(entry.trackedLinkSales, entry.visits),
    refundRate: entry.sales > 0 ? entry.refunded / entry.sales : null,
    signals: fraudSignals({ sales: entry.sales, refunded: entry.refunded, flagged: entry.flagged, visits: entry.visits, linkSales: entry.trackedLinkSales }),
    money: [...entry.money.values()].sort((a, b) => b.commissionMinor - a.commissionMinor || a.currency.localeCompare(b.currency)),
  });
  return {
    rows: [...rows.values()].map(finish).sort((a, b) => b.sales - a.sales || b.visits - a.visits || String(a.affiliate.name).localeCompare(String(b.affiliate.name))),
    totals: finish(totals),
  };
}

/** Commission earned per referral, as chart points for trendBuckets. */
export function commissionSeries(referrals, currency, toMajor) {
  return referrals
    .filter((referral) => referral.currency === currency)
    .map((referral) => ({ createdAt: referral.createdAt, amount: toMajor(commissionMinor(referral), currency), currency }));
}

export const REPORT_CSV_HEADER = [
  "affiliate",
  "affiliate_code",
  "currency",
  "link_visits_tracked",
  "referred_sales",
  "link_sales",
  "code_sales",
  "link_conversion_rate",
  "attributed_amount",
  "amount_after_refunds",
  "commission_earned",
  "payouts_recorded",
  // Added later, after the original columns, so spreadsheets built on the old order keep working.
  "commission_pending",
  "commission_approved",
  "commission_reversed",
  "refunded_or_lost_sales",
  "flagged_referrals",
  "settlement",
];

/** One CSV row per affiliate and currency; an affiliate with no sales gets one row without money. */
export function reportCsvRows(report, majorText) {
  const out = [];
  for (const entry of report.rows) {
    const base = (line) => [
      entry.affiliate.name,
      entry.affiliate.code,
      line?.currency ?? "",
      entry.visits,
      entry.sales,
      entry.linkSales,
      entry.codeSales,
      entry.conversion === null ? "" : entry.conversion.toFixed(4),
      line ? majorText(line.grossMinor, line.currency) : "",
      line ? majorText(line.netMinor, line.currency) : "",
      line ? majorText(line.commissionMinor, line.currency) : "",
      line ? majorText(line.payoutsMinor, line.currency) : "",
      line ? majorText(line.pendingMinor, line.currency) : "",
      line ? majorText(line.approvedMinor, line.currency) : "",
      line ? majorText(line.reversedMinor, line.currency) : "",
      entry.refunded,
      entry.flagged,
      "paid by the seller outside quickpay",
    ];
    if (entry.money.length === 0) out.push(base(null));
    for (const line of entry.money) out.push(base(line));
  }
  return out;
}
