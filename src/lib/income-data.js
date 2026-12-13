import { addDays, nbpRate, prefetchRates, warsawDay } from "@/lib/nbp";
import { appsByPayment as paymentApps } from "@/lib/platform-fees";
import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";
import {
  byDate,
  creditNoteEntry,
  feeEntry,
  feeRefundEntry,
  inPeriod,
  invoiceEntry,
  parsePeriod,
  periodInstants,
  quarterlyLimit,
  summarize,
  toGrosze,
} from "@/lib/income";

const seconds = (date) => Math.floor(date.getTime() / 1000);
const idOf = (value) => (typeof value === "string" ? value : value?.id ?? null);
const INVOICE_LOOKBACK_S = 100 * 86_400;
const CREDIT_NOTE_LOOKBACK_S = 31 * 86_400;
const RATE_CONCURRENCY = 4;

async function collect(list) {
  const rows = [];
  for await (const row of list) rows.push(row);
  return rows;
}

async function appsFor(fees, appsByPayment, db) {
  const paymentIntents = fees.map((fee) => idOf(fee.charge?.payment_intent)).filter(Boolean);
  try {
    return await appsByPayment(db, paymentIntents);
  } catch (error) {
    console.error("income: the app of each payment could not be read:", error?.message ?? error);
    return new Map();
  }
}

// Fee refunds dated in the period, from the platform balance and from the fees listed, without duplicates.
function feeRefunds(fees, refundTransactions) {
  const refunds = new Map();
  for (const fee of fees) for (const refund of fee.refunds?.data ?? []) refunds.set(refund.id, refund);
  for (const transaction of refundTransactions) {
    const source = transaction.source;
    if (source && typeof source === "object" && source.object === "fee_refund") refunds.set(source.id, source);
  }
  return [...refunds.values()];
}

async function feesOfRefunds(stripe, refunds, known) {
  const missing = [...new Set(refunds.map((refund) => idOf(refund.fee)).filter((id) => id && !known.has(id)))];
  const fetched = await Promise.all(
    missing.map((id) =>
      stripe.applicationFees.retrieve(id, { expand: ["charge"] }).catch((error) => {
        console.error(`income: application fee ${id} could not be read:`, error?.code ?? error?.message ?? error);
        return null;
      })
    )
  );
  return fetched.filter(Boolean);
}

async function inBatches(items, size, run) {
  for (let index = 0; index < items.length; index += size) await Promise.all(items.slice(index, index + size).map(run));
}

/** Gives every entry its NBP rate and PLN amount; an entry whose rate NBP cannot give keeps null. */
export async function convert(entries, { now = Date.now(), lookup = nbpRate, prefetch = prefetchRates } = {}) {
  const foreign = entries.filter((item) => item.currency !== "PLN");
  for (const item of entries) if (item.currency === "PLN") item.grosze = item.minor;

  const yesterday = addDays(warsawDay(now), -1);
  const byCurrency = new Map();
  for (const item of foreign) {
    const days = byCurrency.get(item.currency) ?? [];
    days.push(item.day);
    byCurrency.set(item.currency, days);
  }
  await Promise.all(
    [...byCurrency].map(([currency, days]) => {
      const sorted = [...days].sort();
      const to = sorted.at(-1) < yesterday ? sorted.at(-1) : yesterday;
      return prefetch(currency, addDays(sorted[0], -14), to);
    })
  );

  const pairs = [...new Set(foreign.map((item) => `${item.currency}:${item.day}`))];
  const rates = new Map();
  const problems = [];
  await inBatches(pairs, RATE_CONCURRENCY, async (pair) => {
    const [currency, day] = pair.split(":");
    try {
      rates.set(pair, await lookup(currency, day));
    } catch (error) {
      problems.push(error?.message ?? String(error));
    }
  });
  for (const item of foreign) {
    const rate = rates.get(`${item.currency}:${item.day}`);
    if (!rate) continue;
    item.rate = rate;
    item.grosze = toGrosze(item.minor, item.currency, rate.rate);
  }
  return { problems: [...new Set(problems)] };
}

/** Every income entry of a quarter from the platform Stripe account, in PLN, with the quarter's totals. */
export async function loadIncome({
  quarter,
  stripe = getStripe(),
  db = prisma,
  appsByPayment = paymentApps,
  now = Date.now(),
  env = globalThis.process?.env ?? {},
  rates = {},
}) {
  const period = parsePeriod(quarter);
  if (!period || period.kind !== "quarter") throw new Error(`not a quarter: ${quarter}`);
  const { start, end } = periodInstants(period);
  const created = { gte: seconds(start), lt: seconds(end) };

  const [fees, refundTransactions, invoices, notes] = await Promise.all([
    collect(stripe.applicationFees.list({ created, limit: 100, expand: ["data.charge"] })),
    collect(stripe.balanceTransactions.list({ type: "application_fee_refund", created, limit: 100, expand: ["data.source"] })),
    collect(stripe.invoices.list({ status: "paid", created: { gte: created.gte - INVOICE_LOOKBACK_S, lt: created.lt }, limit: 100 })),
    collect(stripe.creditNotes.list({ created: { gte: created.gte - CREDIT_NOTE_LOOKBACK_S, lt: created.lt }, limit: 100, expand: ["data.invoice"] })),
  ]);

  const refunds = feeRefunds(fees, refundTransactions).filter((refund) => inPeriod({ day: warsawDay(refund.created * 1000) }, period));
  const knownFees = new Map(fees.map((fee) => [fee.id, fee]));
  for (const fee of await feesOfRefunds(stripe, refunds, knownFees)) knownFees.set(fee.id, fee);
  const allFees = [...knownFees.values()];
  const apps = await appsFor(allFees, appsByPayment, db);
  const appOfFee = (feeId) => apps.get(idOf(knownFees.get(feeId)?.charge?.payment_intent)) ?? "both";

  const entries = [
    ...fees.map((fee) => feeEntry(fee, appOfFee(fee.id))),
    ...refunds.map((refund) => feeRefundEntry(refund, appOfFee(idOf(refund.fee)))),
    ...invoices.map(invoiceEntry),
    ...notes.map(creditNoteEntry),
  ]
    .filter((item) => item && inPeriod(item, period))
    .sort(byDate);

  const { problems } = await convert(entries, { now, ...rates });
  const limit = quarterlyLimit(period.year, env);
  return { period, entries, problems, summary: summarize(entries, period, limit), generatedAt: new Date(now).toISOString() };
}
