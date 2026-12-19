import { ZERO_DECIMAL } from "@/lib/currencies";

export const AFFILIATE_CODE_PATTERN = /^[A-Z0-9_-]{2,32}$/;
export const AFFILIATE_NAME_MAX = 60;
export const COOKIE_DAYS_MIN = 1;
export const COOKIE_DAYS_MAX = 365;
export const DEFAULT_COOKIE_DAYS = 30;
export const PAYOUT_NOTE_MAX = 200;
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

export function commissionMinor(referral) {
  if (!referral || referral.reversed) return 0;
  const base = Math.max(0, Number(referral.amountMinor) - Number(referral.refundedMinor ?? 0));
  return Math.round((base * Number(referral.commissionPercent)) / 100);
}

export function referralStatus(referral) {
  const owed = commissionMinor(referral);
  const paid = referral.paidMinor ?? null;
  if (paid === null) return owed === 0 ? "void" : "unpaid";
  if (paid === owed) return "paid";
  return paid > owed ? "overpaid" : "unpaid";
}

// Per currency: commission earned after refunds, recorded payouts and what is still owed.
export function balances(referrals, payouts = []) {
  const byCurrency = new Map();
  const line = (currency) => {
    if (!byCurrency.has(currency)) byCurrency.set(currency, { currency, salesMinor: 0, earnedMinor: 0, paidMinor: 0, owedMinor: 0, count: 0 });
    return byCurrency.get(currency);
  };
  for (const referral of referrals) {
    const entry = line(referral.currency);
    entry.count += 1;
    entry.salesMinor += Math.max(0, Number(referral.amountMinor) - Number(referral.refundedMinor ?? 0)) * (referral.reversed ? 0 : 1);
    entry.earnedMinor += commissionMinor(referral);
  }
  for (const payout of payouts) line(payout.currency).paidMinor += Number(payout.amountMinor);
  for (const entry of byCurrency.values()) entry.owedMinor = entry.earnedMinor - entry.paidMinor;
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
];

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
  affiliate: { select: { name: true, code: true } },
  sale: { select: { itemName: true } },
});

export function referralCsvRow(referral) {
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
  ];
}

export const PAYOUT_CSV_HEADER = ["date", "affiliate", "affiliate_code", "currency", "amount", "note"];

export function payoutCsvRow(payout) {
  return [
    new Date(payout.createdAt).toISOString(),
    payout.affiliate?.name ?? "",
    payout.affiliate?.code ?? "",
    payout.currency,
    majorText(payout.amountMinor, payout.currency),
    payout.note ?? "",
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
