import { PLATFORM_FEES_KIND, ZERO_DECIMAL, documentKind, invoiceApp } from "@/lib/billing-documents";
import { warsawDay } from "@/lib/nbp";

// The owner's sales record (uproszczona ewidencja sprzedaży) and the quarterly revenue limit of a
// działalność nierejestrowana: 225% of the minimum wage per quarter from 2026 (art. 5 ust. 1 Prawa przedsiębiorców).
export const LIMIT_PERCENT = 225;
export const WARNING_PERCENT = 80;

const MINIMUM_WAGE = {
  2026: { amount: 4806, source: "Dz.U. 2025 poz. 1242" },
  2027: { amount: 4950, source: "Dz.U. 2026 poz. 1213" },
};

/** The quarterly limit for a year in grosze; MINIMUM_WAGE_<year> (PLN) overrides or adds a year. */
export function quarterlyLimit(year, env = globalThis.process?.env ?? {}) {
  const override = Number(String(env[`MINIMUM_WAGE_${year}`] ?? "").replace(",", "."));
  const builtIn = MINIMUM_WAGE[year];
  const wage = override > 0 ? override : builtIn?.amount;
  if (!wage || year < 2026) return null;
  const wageGrosze = Math.round(wage * 100);
  return {
    year,
    wageGrosze,
    grosze: Math.round((wageGrosze * LIMIT_PERCENT) / 100),
    source: override > 0 ? `MINIMUM_WAGE_${year}` : builtIn.source,
  };
}

/** ok below 80%, warning from 80%, reached at exactly 100%, over above it. */
export function limitLevel(netGrosze, limitGrosze) {
  if (!(limitGrosze > 0)) return "none";
  if (netGrosze > limitGrosze) return "over";
  if (netGrosze === limitGrosze) return "reached";
  if (netGrosze * 100 >= limitGrosze * WARNING_PERCENT) return "warning";
  return "ok";
}

const QUARTER = /^(\d{4})-Q([1-4])$/;
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const pad = (value) => String(value).padStart(2, "0");

const lastDayOf = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export const quarterOfDay = (day) => `${day.slice(0, 4)}-Q${Math.ceil(Number(day.slice(5, 7)) / 3)}`;
export const monthOfDay = (day) => day.slice(0, 7);

/** A month (2026-11) or quarter (2026-Q4) as its first and last Warsaw day, or null. */
export function parsePeriod(value) {
  const text = String(value ?? "");
  const quarter = QUARTER.exec(text);
  if (quarter) {
    const year = Number(quarter[1]);
    const first = (Number(quarter[2]) - 1) * 3 + 1;
    return {
      kind: "quarter",
      id: text,
      year,
      quarter: text,
      months: [0, 1, 2].map((offset) => `${year}-${pad(first + offset)}`),
      from: `${year}-${pad(first)}-01`,
      to: `${year}-${pad(first + 2)}-${pad(lastDayOf(year, first + 2))}`,
    };
  }
  const month = MONTH.exec(text);
  if (month) {
    const year = Number(month[1]);
    const number = Number(month[2]);
    return {
      kind: "month",
      id: text,
      year,
      quarter: quarterOfDay(`${text}-01`),
      months: [text],
      from: `${text}-01`,
      to: `${text}-${pad(lastDayOf(year, number))}`,
    };
  }
  return null;
}

export const currentQuarter = (now = Date.now()) => quarterOfDay(warsawDay(now));

/** The period asked for, or the current quarter when it is missing, malformed or still ahead. */
export function pickPeriod(requested, now = Date.now()) {
  const latest = currentQuarter(now);
  const asked = parsePeriod(requested);
  return { latest, period: asked && asked.quarter <= latest ? asked : parsePeriod(latest) };
}

/** Instants that safely cover a period of Warsaw days; entries are then filtered by their Warsaw day. */
export function periodInstants(period) {
  const DAY = 86_400_000;
  return {
    start: new Date(new Date(`${period.from}T00:00:00Z`).getTime() - DAY),
    end: new Date(new Date(`${period.to}T00:00:00Z`).getTime() + 2 * DAY),
  };
}

export const unitsPerMajor = (currency) => (ZERO_DECIMAL.has(String(currency).toUpperCase()) ? 1 : 100);

function decimalParts(rate) {
  const text = String(rate);
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error(`not a plain decimal rate: ${text}`);
  const [whole, fraction = ""] = text.split(".");
  return { scaled: BigInt(whole + fraction), scale: 10n ** BigInt(fraction.length) };
}

/** An amount in minor units times an NBP rate, exactly, rounded half away from zero to whole grosze. */
export function toGrosze(minor, currency, rate) {
  const amount = BigInt(Math.trunc(Number(minor)));
  if (String(currency).toUpperCase() === "PLN") return Number(amount);
  const { scaled, scale } = decimalParts(rate);
  const numerator = amount * scaled * 100n;
  const denominator = BigInt(unitsPerMajor(currency)) * scale;
  const size = numerator < 0n ? -numerator : numerator;
  const rounded = (size * 2n + denominator) / (2n * denominator);
  return Number(numerator < 0n ? -rounded : rounded);
}

const idOf = (value) => (typeof value === "string" ? value : value?.id ?? null);
const upper = (value) => String(value ?? "").toUpperCase();

const PLAN_PRODUCTS = { quicksystems_pro: "Pro", quicksystems_network: "Network" };

export const APP_LABELS = { quickpay: "quickpay", quickshop: "quickshop", both: "quickpay and quickshop" };

export const KIND_LABELS = {
  subscription: { en: "Plan invoice", pl: "Faktura za plan" },
  platform_fee: { en: "Platform fee", pl: "Opłata platformy" },
  fee_refund: { en: "Platform fee refund", pl: "Zwrot opłaty platformy" },
  credit_note: { en: "Credit note", pl: "Faktura korygująca" },
};

function planOfInvoice(invoice) {
  for (const line of invoice?.lines?.data ?? []) {
    const product = idOf(line?.pricing?.price_details?.product);
    if (PLAN_PRODUCTS[product]) return { plan: PLAN_PRODUCTS[product], shared: true };
  }
  return { plan: null, shared: false };
}

// The current plans cover both apps; a plan sold before Network belongs to the app that sold it.
function appOfInvoice(invoice) {
  if (planOfInvoice(invoice).shared) return "both";
  return invoiceApp(invoice) === "quickshop" ? "quickshop" : "quickpay";
}

function earliest(...times) {
  const valid = times.map(Number).filter((time) => time > 0);
  return valid.length ? Math.min(...valid) : null;
}

function entry({ id, kind, at, reference, app, currency, minor, related = null, plan = null }) {
  return { id, kind, at: at * 1000, day: warsawDay(at * 1000), reference: reference || id, app, currency, minor, related, plan, rate: null, grosze: null };
}

/** A paid plan invoice, dated when it was issued or paid, whichever came first; null for anything else. */
export function invoiceEntry(invoice) {
  if (invoice?.status !== "paid" || documentKind(invoice) === PLATFORM_FEES_KIND) return null;
  const minor = Number(invoice.total ?? 0) - Number(invoice.pre_payment_credit_notes_amount ?? 0);
  if (!minor) return null;
  const transitions = invoice.status_transitions ?? {};
  const at = earliest(transitions.finalized_at, transitions.paid_at) ?? Number(invoice.created);
  return entry({
    id: invoice.id,
    kind: "subscription",
    at,
    reference: invoice.number,
    app: appOfInvoice(invoice),
    currency: upper(invoice.currency),
    minor,
    plan: planOfInvoice(invoice).plan,
  });
}

/** The part of a credit note given back after the invoice was paid, as a negative entry. */
export function creditNoteEntry(note) {
  if (!note?.id || note.status === "void") return null;
  const invoice = typeof note.invoice === "object" ? note.invoice : null;
  if (invoice && documentKind(invoice) === PLATFORM_FEES_KIND) return null;
  const minor = Number(note.post_payment_amount ?? 0);
  if (!(minor > 0)) return null;
  return entry({
    id: note.id,
    kind: "credit_note",
    at: Number(note.effective_at ?? note.created),
    reference: note.number,
    app: invoice ? appOfInvoice(invoice) : "both",
    currency: upper(note.currency),
    minor: -minor,
    related: invoice?.number ?? idOf(note.invoice),
  });
}

export function feeEntry(fee, app = "both") {
  if (!fee?.id || !(Number(fee.amount) > 0)) return null;
  return entry({ id: fee.id, kind: "platform_fee", at: Number(fee.created), reference: fee.id, app, currency: upper(fee.currency), minor: Number(fee.amount) });
}

export function feeRefundEntry(refund, app = "both") {
  if (!refund?.id || !(Number(refund.amount) > 0)) return null;
  return entry({
    id: refund.id,
    kind: "fee_refund",
    at: Number(refund.created),
    reference: refund.id,
    app,
    currency: upper(refund.currency),
    minor: -Number(refund.amount),
    related: idOf(refund.fee),
  });
}

export function describe(item, language = "en") {
  const label = KIND_LABELS[item.kind]?.[language] ?? item.kind;
  const plan = item.plan ? ` ${item.plan}` : "";
  const app = language === "pl" ? APP_LABELS[item.app].replace(" and ", " i ") : APP_LABELS[item.app];
  const related = item.related ? (language === "pl" ? `, do ${item.related}` : `, for ${item.related}`) : "";
  return `${label}${plan}, ${app}${related}`;
}

export const byDate = (a, b) => a.at - b.at || a.id.localeCompare(b.id);

export const inPeriod = (item, period) => item.day >= period.from && item.day <= period.to;

function blankTotals() {
  return { count: 0, income: 0, deductions: 0, net: 0, missing: 0 };
}

function add(totals, item) {
  totals.count += 1;
  if (item.grosze == null) {
    totals.missing += 1;
    return;
  }
  if (item.grosze >= 0) totals.income += item.grosze;
  else totals.deductions += item.grosze;
  totals.net += item.grosze;
}

/** PLN totals of a quarter and its months, and the day its running total first went over the limit. */
export function summarize(entries, quarterPeriod, limit) {
  const months = new Map(quarterPeriod.months.map((month) => [month, { month, ...blankTotals() }]));
  const quarter = { quarter: quarterPeriod.id, ...blankTotals() };
  let running = 0;
  let crossedOn = null;
  for (const item of [...entries].filter((item) => inPeriod(item, quarterPeriod)).sort(byDate)) {
    add(quarter, item);
    const month = months.get(monthOfDay(item.day));
    if (month) add(month, item);
    running += item.grosze ?? 0;
    if (limit && !crossedOn && running > limit.grosze) crossedOn = item.day;
  }
  return {
    months: [...months.values()],
    quarter,
    limit,
    level: limit ? limitLevel(quarter.net, limit.grosze) : "none",
    crossedOn,
  };
}

export function formatPln(grosze) {
  const sign = grosze < 0 ? "-" : "";
  const value = Math.abs(grosze);
  const whole = Math.floor(value / 100).toLocaleString("en-GB");
  return `${sign}${whole}.${pad(value % 100)} PLN`;
}

export function formatOriginal(minor, currency) {
  const units = unitsPerMajor(currency);
  const decimals = units === 1 ? 0 : 2;
  const sign = minor < 0 ? "-" : "";
  const value = Math.abs(minor);
  const whole = Math.floor(value / units).toLocaleString("en-GB");
  return `${sign}${whole}${decimals ? `.${pad(value % units)}` : ""} ${currency}`;
}

const FORMULA_START = /^[=+\-@\t\r]/;
const text = (value) => {
  const raw = value == null ? "" : String(value);
  return `"${(FORMULA_START.test(raw) ? `'${raw}` : raw).replace(/"/g, '""')}"`;
};
const plainNumber = (minor, units) => {
  const sign = minor < 0 ? "-" : "";
  const value = Math.abs(minor);
  if (units === 1) return `${sign}${value}`;
  return `${sign}${Math.floor(value / units)},${pad(value % units)}`;
};

export const CSV_HEADER = [
  "Lp.",
  "Data przychodu",
  "Dokument",
  "Opis",
  "Kwota",
  "Waluta",
  "Kurs średni NBP",
  "Tabela NBP",
  "Data kursu",
  "Kwota PLN",
  "Narastająco PLN",
];

/** The period's entries for the uproszczona ewidencja sprzedaży: semicolons and decimal commas, for Excel in Polish. */
export function ewidencjaCsv(entries, period) {
  let running = 0;
  const rows = entries
    .filter((item) => inPeriod(item, period))
    .sort(byDate)
    .map((item, index) => {
      running += item.grosze;
      return [
        index + 1,
        item.day,
        text(item.reference),
        text(describe(item, "pl")),
        plainNumber(item.minor, unitsPerMajor(item.currency)),
        item.currency,
        item.rate ? item.rate.rate.replace(".", ",") : "",
        item.rate ? text(item.rate.table) : "",
        item.rate ? item.rate.date : "",
        plainNumber(item.grosze, 100),
        plainNumber(running, 100),
      ].join(";");
    });
  return `﻿${[CSV_HEADER.join(";"), ...rows].join("\r\n")}\r\n`;
}
