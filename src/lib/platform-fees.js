import { PLATFORM_FEES_KIND } from "@/lib/billing-documents";
import { ensureIssuerFooter, issuerFooter } from "@/lib/issuer";

// Monthly documents for the platform fees a seller already paid as Stripe application fees.
// Each is a Stripe invoice on the platform account, one per seller, month and currency
// (a Stripe invoice holds one currency), marked paid out of band so no money moves.
export const FEE_TIME_ZONE = "Europe/Warsaw";
const APP_LABEL = { quickshop: "quickshop", quickpay: "quickpay", other: "quickpay and quickshop" };
const APP_ORDER = ["quickshop", "quickpay", "other"];
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

function zoneOffsetMs(instant, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(instant)
      .map((part) => [part.type, part.value])
  );
  const local = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return local - Math.floor(instant.getTime() / 1000) * 1000;
}

function monthStart(year, month, timeZone) {
  const guess = new Date(Date.UTC(year, month, 1));
  const first = new Date(guess.getTime() - zoneOffsetMs(guess, timeZone));
  return new Date(guess.getTime() - zoneOffsetMs(first, timeZone));
}

/** The calendar month before `now`, with its bounds in the issuer's time zone. */
export function previousMonth(now = new Date(), timeZone = FEE_TIME_ZONE) {
  const local = new Date(now.getTime() + zoneOffsetMs(now, timeZone));
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const startYear = month === 0 ? year - 1 : year;
  const startMonth = month === 0 ? 11 : month - 1;
  return {
    period: `${startYear}-${String(startMonth + 1).padStart(2, "0")}`,
    title: MONTH.format(new Date(Date.UTC(startYear, startMonth, 1))),
    start: monthStart(startYear, startMonth, timeZone),
    end: monthStart(year, month, timeZone),
  };
}

const seconds = (date) => Math.floor(date.getTime() / 1000);
const idOf = (value) => (typeof value === "string" ? value : value?.id ?? null);

/** Application fees created in [start, end), net of fee refunds, grouped by connected account and currency. */
export async function collectFees(stripe, { start, end }) {
  const fees = [];
  const list = stripe.applicationFees.list({
    created: { gte: seconds(start), lt: seconds(end) },
    limit: 100,
    expand: ["data.charge"],
  });
  for await (const fee of list) {
    const net = Number(fee.amount ?? 0) - Number(fee.amount_refunded ?? 0);
    const account = idOf(fee.account);
    if (!account || !(net > 0)) continue;
    fees.push({
      id: fee.id,
      account,
      currency: String(fee.currency ?? "").toUpperCase(),
      amount: net,
      paymentIntentId: idOf(fee.charge?.payment_intent),
    });
  }
  return fees;
}

/** Which app sold each payment, from the orders (quickshop) and sales (quickpay) tables. */
export async function appsByPayment(prisma, paymentIntentIds) {
  const ids = [...new Set(paymentIntentIds.filter(Boolean))];
  const apps = new Map();
  for (let index = 0; index < ids.length; index += 500) {
    const chunk = ids.slice(index, index + 500);
    const [orders, sales] = await Promise.all([
      prisma.order.findMany({ where: { paymentIntentId: { in: chunk } }, select: { paymentIntentId: true } }),
      prisma.sale.findMany({ where: { paymentIntentId: { in: chunk } }, select: { paymentIntentId: true } }),
    ]);
    for (const row of sales) apps.set(row.paymentIntentId, "quickpay");
    for (const row of orders) apps.set(row.paymentIntentId, "quickshop");
  }
  return apps;
}

/** One document per account and currency, with a line per app. */
export function feeDocuments(fees, apps) {
  const documents = new Map();
  for (const fee of fees) {
    const key = `${fee.account}:${fee.currency}`;
    const document = documents.get(key) ?? { account: fee.account, currency: fee.currency, lines: new Map() };
    const app = apps.get(fee.paymentIntentId) ?? "other";
    const line = document.lines.get(app) ?? { app, amount: 0, count: 0 };
    line.amount += fee.amount;
    line.count += 1;
    document.lines.set(app, line);
    documents.set(key, document);
  }
  return [...documents.values()].map((document) => ({
    ...document,
    lines: APP_ORDER.map((app) => document.lines.get(app)).filter(Boolean),
    total: [...document.lines.values()].reduce((sum, line) => sum + line.amount, 0),
  }));
}

export const lineDescription = ({ app, count }) =>
  `${APP_LABEL[app] ?? APP_LABEL.other} platform fees, ${count} ${count === 1 ? "payment" : "payments"}`;

async function billingCustomer(stripe, prisma, user) {
  if (user.stripeCustomerId) return user.stripeCustomerId;
  const customer = await stripe.customers.create(
    { email: user.email || undefined, name: user.name || undefined, metadata: { userId: user.id } },
    { idempotencyKey: `quickpay-pro-customer:${user.id}` }
  );
  const saved = await prisma.user.updateMany({
    where: { id: user.id, stripeCustomerId: null, deletedAt: null },
    data: { stripeCustomerId: customer.id },
  });
  if (saved.count) return customer.id;
  const current = await prisma.user.findUnique({ where: { id: user.id }, select: { stripeCustomerId: true } });
  return current?.stripeCustomerId || null;
}

const matches = (invoice, period, currency) =>
  invoice?.metadata?.quicksystems_kind === PLATFORM_FEES_KIND &&
  invoice.metadata?.quicksystems_fee_period === period &&
  String(invoice.currency).toUpperCase() === currency &&
  invoice.status !== "void";

async function existingDocument(stripe, customer, { period, end }, currency) {
  for await (const invoice of stripe.invoices.list({ customer, created: { gte: seconds(end) }, limit: 100 })) {
    if (matches(invoice, period, currency)) return invoice;
  }
  return null;
}

/** Creates, fills and marks paid one seller's document; every step resumes where an earlier run stopped. */
export async function issueDocument(stripe, { customer, userId, month, document, env = process.env }) {
  const { period, title, start, end } = month;
  const currency = document.currency;
  let invoice = await existingDocument(stripe, customer, month, currency);
  if (!invoice) {
    invoice = await stripe.invoices.create(
      {
        customer,
        currency: currency.toLowerCase(),
        collection_method: "send_invoice",
        days_until_due: 0,
        auto_advance: false,
        pending_invoice_items_behavior: "exclude",
        description: `Platform fees, ${title}`,
        footer: issuerFooter(env),
        metadata: {
          quicksystems_kind: PLATFORM_FEES_KIND,
          quicksystems_fee_period: period,
          userId,
          account: document.account,
        },
      },
      { idempotencyKey: `platform-fees:${userId}:${period}:${currency}` }
    );
  }
  if (invoice.status === "draft" && !(invoice.lines?.total_count ?? invoice.lines?.data?.length ?? 0)) {
    invoice = await stripe.invoices.addLines(
      invoice.id,
      {
        lines: document.lines.map((line) => ({
          description: lineDescription(line),
          amount: line.amount,
          period: { start: seconds(start), end: seconds(end) - 1 },
          metadata: { app: line.app },
        })),
      },
      { idempotencyKey: `platform-fees-lines:${invoice.id}` }
    );
  }
  // Paying the draft finalises it and marks it paid in one step. Finalising first would let Stripe
  // move a total below its minimum charge onto the customer's balance, to be charged again later.
  if (invoice.status === "draft" || invoice.status === "open") {
    invoice = await stripe.invoices.pay(invoice.id, { paid_out_of_band: true }, { idempotencyKey: `platform-fees-paid:${invoice.id}` });
  }
  return invoice;
}

/** The monthly run: safe to repeat, and it stops early when its time budget runs out. */
export async function issueFeeDocuments({ stripe, prisma, now = new Date(), budgetMs = 240_000, env = process.env, log = console }) {
  const started = Date.now();
  const month = previousMonth(now);
  const fees = await collectFees(stripe, month);
  const apps = await appsByPayment(prisma, fees.map((fee) => fee.paymentIntentId));
  const documents = feeDocuments(fees, apps);
  const accounts = [...new Set(documents.map((document) => document.account))];
  const users = await prisma.user.findMany({
    where: { stripeAccountId: { in: accounts } },
    select: { id: true, email: true, name: true, stripeAccountId: true, stripeCustomerId: true, deletedAt: true },
  });
  const byAccount = new Map(users.map((user) => [user.stripeAccountId, user]));

  const result = { period: month.period, documents: documents.length, issued: 0, skipped: 0, failed: 0, complete: true };
  const footers = new Set();
  for (const document of documents) {
    if (Date.now() - started > budgetMs) {
      result.complete = false;
      break;
    }
    const user = byAccount.get(document.account);
    if (!user || user.deletedAt) {
      log.warn?.(`platform fees of ${document.account} for ${month.period} have no active seller; no document issued`);
      result.skipped += 1;
      continue;
    }
    try {
      const customer = await billingCustomer(stripe, prisma, user);
      if (!customer) {
        result.skipped += 1;
        continue;
      }
      if (!footers.has(customer)) {
        await ensureIssuerFooter(stripe, customer, env);
        footers.add(customer);
      }
      const invoice = await issueDocument(stripe, { customer, userId: user.id, month, document, env });
      if (invoice.status === "paid") result.issued += 1;
      else result.failed += 1;
    } catch (error) {
      result.failed += 1;
      log.error?.(`platform fee document for ${user.id} ${month.period} ${document.currency} failed:`, error?.code ?? error?.message ?? error);
    }
  }
  if (result.failed) result.complete = false;
  return result;
}
