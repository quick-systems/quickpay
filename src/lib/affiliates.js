import { ZERO_DECIMAL } from "@/lib/currencies";

export const AFFILIATE_CODE_PATTERN = /^[A-Z0-9_-]{2,32}$/;
export const AFFILIATE_NAME_MAX = 60;
export const COOKIE_DAYS_MIN = 1;
export const COOKIE_DAYS_MAX = 365;
export const DEFAULT_COOKIE_DAYS = 30;
export const PAYOUT_NOTE_MAX = 200;
// Days a commission stays pending before it counts as approved: refunds and disputes mostly arrive in this window.
export const HOLD_DAYS_MIN = 0;
export const HOLD_DAYS_MAX = 90;
export const DEFAULT_HOLD_DAYS = 14;
// Why a referral carries no commission until the seller clears it: found at the sale, or the seller's own call.
export const REFERRAL_FLAGS = Object.freeze(["self_referral", "manual"]);
// Said wherever commission shows up, because quickpay never holds the seller's money and never pays anyone out.
export const LEDGER_NOTE = "You pay affiliates yourself; quickpay only keeps the ledger.";
const DAY_MS = 86_400_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const normaliseAffiliateCode = (value) => (typeof value === "string" ? value.trim().toUpperCase().slice(0, 64) : "");

function readPercent(value) {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim().replace(",", ".") : "";
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) return NaN;
  return Number(text);
}

export function affiliateInput(body, { editing = false } = {}) {
  const data = {};
  if (!editing || body?.name !== undefined) {
    const name = typeof body?.name === "string" ? body.name.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "";
    if (!name) return { error: "Give the affiliate a name" };
    if (name.length > AFFILIATE_NAME_MAX) return { error: `The name can be at most ${AFFILIATE_NAME_MAX} characters` };
    data.name = name;
  }
  if (!editing) {
    const code = normaliseAffiliateCode(body?.code);
    if (!AFFILIATE_CODE_PATTERN.test(code)) return { error: "Code must be 2-32 letters, numbers, - or _" };
    data.code = code;
  }
  if (!editing || body?.commissionPercent !== undefined) {
    const percent = readPercent(body?.commissionPercent);
    if (!Number.isFinite(percent) || percent <= 0 || percent > 100) return { error: "Commission must be above 0 and at most 100 percent, with up to 2 decimals" };
    data.commissionPercent = percent;
  }
  if (!editing || body?.email !== undefined) {
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (email && (email.length > 200 || !EMAIL.test(email))) return { error: "Enter a valid email, or leave it empty" };
    data.email = email || null;
  }
  if (editing && body?.active !== undefined) {
    if (typeof body.active !== "boolean") return { error: "active must be true or false" };
    data.active = body.active;
  }
  if (Object.keys(data).length === 0) return { error: "Nothing to update" };
  return { data };
}

export function cookieDaysInput(value) {
  const days = Number(value);
  if (!Number.isInteger(days) || days < COOKIE_DAYS_MIN || days > COOKIE_DAYS_MAX) {
    return { error: `The window must be ${COOKIE_DAYS_MIN} to ${COOKIE_DAYS_MAX} days` };
  }
  return { value: days };
}

export function holdDaysInput(value) {
  const days = Number(value);
  if (!Number.isInteger(days) || days < HOLD_DAYS_MIN || days > HOLD_DAYS_MAX) {
    return { error: `The hold period must be ${HOLD_DAYS_MIN} to ${HOLD_DAYS_MAX} days` };
  }
  return { value: days };
}

// First touch from a referral link still counts while it is younger than the seller's window.
export function withinWindow(touchedAt, days, now = Date.now()) {
  const at = Number(touchedAt);
  if (!Number.isFinite(at) || at <= 0) return false;
  if (at > now + 5 * 60 * 1000) return false;
  return now - at <= days * 24 * 60 * 60 * 1000;
}

// A typed code beats a stored link; a link only counts inside the window.
export function pickAttribution({ typed = null, linked = null, linkedAt = null, days = DEFAULT_COOKIE_DAYS, now = Date.now() }) {
  if (typed?.active) return { affiliate: typed, source: "code" };
  if (linked?.active && withinWindow(linkedAt ?? now, days, now)) return { affiliate: linked, source: "link" };
  return null;
}

// The commission as the sale was attributed, before any refund, dispute or flag took part of it away.
export function grossCommissionMinor(referral) {
  if (!referral) return 0;
  return Math.round((Math.max(0, Number(referral.amountMinor) || 0) * Number(referral.commissionPercent)) / 100);
}

export function commissionMinor(referral) {
  if (!referral || referral.reversed || referral.flag) return 0;
  const base = Math.max(0, Number(referral.amountMinor) - Number(referral.refundedMinor ?? 0));
  return Math.round((base * Number(referral.commissionPercent)) / 100);
}

// Whether a payout was recorded against this referral and how it compares with the commission now. The values of the
// old "status" export column, kept as they were so seller spreadsheets read the same.
export function referralStatus(referral) {
  const owed = commissionMinor(referral);
  const paid = referral.paidMinor ?? null;
  if (paid === null) return owed === 0 ? "void" : "unpaid";
  if (paid === owed) return "paid";
  return paid > owed ? "overpaid" : "unpaid";
}

// The same, with a payout that covered only part of the commission named as such.
export function paymentStatus(referral) {
  const owed = commissionMinor(referral);
  const paid = Math.max(0, Number(referral.paidMinor ?? 0) || 0);
  if (paid === 0) return owed === 0 ? "void" : "unpaid";
  if (paid === owed) return "paid";
  return paid > owed ? "overpaid" : "partially_paid";
}

export const holdEndsAt = (referral, holdDays = DEFAULT_HOLD_DAYS) => new Date(new Date(referral.createdAt).getTime() + Math.max(0, Number(holdDays) || 0) * DAY_MS);

const disputeOpen = (referral) => Boolean(referral.sale?.disputedAt) && !referral.sale?.disputeClosedAt;

/**
 * Where a referral's commission stands, worked out from the data each time (nothing has to run on a schedule):
 *   reversed: nothing is owed, because the sale was fully refunded, a dispute was lost, or the referral is flagged
 *   pending:  inside the seller's hold period, or a dispute on the sale is still open
 *   approved: the hold passed and the sale stands (a partial refund only lowers the commission)
 */
export function commissionState(referral, { holdDays = DEFAULT_HOLD_DAYS, now = Date.now() } = {}) {
  if (referral.flag || referral.reversed) return "reversed";
  if (Number(referral.amountMinor) - Number(referral.refundedMinor ?? 0) <= 0) return "reversed";
  if (disputeOpen(referral)) return "pending";
  if (Number(now) < holdEndsAt(referral, holdDays).getTime()) return "pending";
  return "approved";
}

/**
 * Per currency: commission by state, payouts the seller recorded and what is approved but not yet paid.
 * owedMinor counts approved commission (plus pending commission a payout already covered, from before the hold
 * existed) minus every recorded payout. It is what the seller owes the affiliate under their own agreement, never
 * money quickpay holds. Without a hold (the default here, for callers that do not pass one) owed is earned minus paid.
 */
export function balances(referrals, payouts = [], { holdDays = 0, now = Date.now() } = {}) {
  const byCurrency = new Map();
  const line = (currency) => {
    if (!byCurrency.has(currency)) {
      byCurrency.set(currency, {
        currency,
        salesMinor: 0,
        earnedMinor: 0,
        paidMinor: 0,
        owedMinor: 0,
        count: 0,
        pendingMinor: 0,
        approvedMinor: 0,
        reversedMinor: 0,
        coveredPendingMinor: 0,
        pendingCount: 0,
        approvedCount: 0,
        reversedCount: 0,
        flaggedCount: 0,
      });
    }
    return byCurrency.get(currency);
  };
  for (const referral of referrals) {
    const entry = line(referral.currency);
    const commission = commissionMinor(referral);
    const state = commissionState(referral, { holdDays, now });
    entry.count += 1;
    entry.salesMinor += Math.max(0, Number(referral.amountMinor) - Number(referral.refundedMinor ?? 0)) * (referral.reversed || referral.flag ? 0 : 1);
    entry.earnedMinor += commission;
    entry.reversedMinor += Math.max(0, grossCommissionMinor(referral) - commission);
    entry[`${state}Count`] += 1;
    if (referral.flag) entry.flaggedCount += 1;
    if (state === "pending") {
      entry.pendingMinor += commission;
      entry.coveredPendingMinor += Math.min(commission, Math.max(0, Number(referral.paidMinor ?? 0) || 0));
    }
    if (state === "approved") entry.approvedMinor += commission;
  }
  for (const payout of payouts) line(payout.currency).paidMinor += Number(payout.amountMinor);
  for (const entry of byCurrency.values()) entry.owedMinor = entry.approvedMinor + entry.coveredPendingMinor - entry.paidMinor;
  return [...byCurrency.values()].sort((a, b) => b.earnedMinor - a.earnedMinor || a.currency.localeCompare(b.currency));
}

export const minorToMajor = (minor, currency) => Number(minor ?? 0) / (ZERO_DECIMAL.has(String(currency).toUpperCase()) ? 1 : 100);

export const majorText = (minor, currency) => minorToMajor(minor, currency).toFixed(ZERO_DECIMAL.has(String(currency).toUpperCase()) ? 0 : 2);

const FORMULA_START = /(^|[;,\t\r\n|"'])([\s"']*)([=+\-@\t\r])/g;

export function csvCell(value) {
  const text = (value === null || value === undefined ? "" : String(value)).replace(FORMULA_START, "$1$2'$3");
  return `"${text.replace(/"/g, '""')}"`;
}

export const REFERRAL_CSV_HEADER = [
  "date",
  "affiliate",
  "affiliate_code",
  "source",
  "product",
  "currency",
  "sale_amount",
  "refunded",
  "commission_percent",
  "commission",
  "status",
  "settled_at",
  // Added later, after the original columns, so spreadsheets built on the old order keep working.
  "commission_state",
  "payment_status",
  "approved_from",
  "flag",
  "commission_before_reversal",
  "settlement",
];

// The value of the "settlement" column: quickpay keeps the ledger, the seller pays.
export const SETTLEMENT_TEXT = "paid by the seller outside quickpay";

// The fields referralCsvRow reads, for the affiliate export and scheduled exports.
export const REFERRAL_EXPORT_SELECT = Object.freeze({
  createdAt: true,
  source: true,
  currency: true,
  amountMinor: true,
  refundedMinor: true,
  reversed: true,
  commissionPercent: true,
  paidMinor: true,
  paidAt: true,
  flag: true,
  affiliate: { select: { name: true, code: true } },
  sale: { select: { itemName: true, disputedAt: true, disputeClosedAt: true } },
});

// `options` holds the seller's hold days; a number (an index from Array.map) or nothing means the default hold.
export function referralCsvRow(referral, options) {
  const { holdDays = DEFAULT_HOLD_DAYS, now = Date.now() } = options && typeof options === "object" ? options : {};
  return [
    new Date(referral.createdAt).toISOString(),
    referral.affiliate?.name ?? "",
    referral.affiliate?.code ?? "",
    referral.source,
    referral.sale?.itemName ?? "",
    referral.currency,
    majorText(referral.amountMinor, referral.currency),
    majorText(referral.refundedMinor, referral.currency),
    Number(referral.commissionPercent).toFixed(2),
    majorText(commissionMinor(referral), referral.currency),
    referral.reversed ? "reversed" : referralStatus(referral),
    referral.paidAt ? new Date(referral.paidAt).toISOString() : "",
    commissionState(referral, { holdDays, now }),
    paymentStatus(referral),
    holdEndsAt(referral, holdDays).toISOString(),
    referral.flag ?? "",
    majorText(grossCommissionMinor(referral), referral.currency),
    SETTLEMENT_TEXT,
  ];
}

export const PAYOUT_CSV_HEADER = ["date", "affiliate", "affiliate_code", "currency", "amount", "note", "settlement"];

export function payoutCsvRow(payout) {
  return [
    new Date(payout.createdAt).toISOString(),
    payout.affiliate?.name ?? "",
    payout.affiliate?.code ?? "",
    payout.currency,
    majorText(payout.amountMinor, payout.currency),
    payout.note ?? "",
    SETTLEMENT_TEXT,
  ];
}

export function toCsv(header, rows) {
  return [header.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))].join("\n");
}

// Referral links: the seller's own sites and published product pages, with ?ref=CODE.
export function referralLink(base, code) {
  try {
    const url = new URL(base);
    url.searchParams.set("ref", code);
    return url.toString();
  } catch {
    return null;
  }
}
