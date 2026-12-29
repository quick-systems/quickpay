import { prisma } from "@/lib/prisma";
import { getStripe, platformApplicationId } from "@/lib/stripe";
import { applicationFee, feePercentForUser } from "@/lib/fees";
import { PLAN_FIELDS } from "@/lib/plans";
import { fromMinorUnits, isCurrency } from "@/lib/currencies";
import { deliverWebhook } from "@/lib/deliver-webhook";
import { websiteWebhookSecret } from "@/lib/stored-secret";
import { invoiceForPayment, stripeDocumentUrl } from "@/lib/billing-documents";
import { manageUrlFor } from "@/lib/website-subscription-portal";
import { notifySeller, notifySubscriptionEvent } from "@/lib/seller-notifications";
import {
  BILLING_STATUSES,
  DEFAULT_GRACE_DAYS,
  ENDED_STATUSES,
  hasAccess,
  isWebsiteSubscriptionMeta,
  lifecycleEvents,
  nextAccessUntil,
  stripeAccessUntil,
  subscriptionFields,
  subscriptionPayload,
} from "@/lib/website-subscriptions";

const idOf = (value) => (typeof value === "string" ? value : value?.id ?? null);

const unixDate = (value) => {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null;
};

const iso = (value) => (value ? value.toISOString() : null);

export const ROW_SELECT = {
  id: true,
  sellerId: true,
  websiteId: true,
  buttonId: true,
  stripeAccountId: true,
  stripeSubscriptionId: true,
  stripeCustomerId: true,
  customerEmail: true,
  productName: true,
  interval: true,
  amount: true,
  currency: true,
  status: true,
  trialEnd: true,
  cancelAtPeriodEnd: true,
  currentPeriodEnd: true,
  accessUntil: true,
  accessEndedAt: true,
  canceledAt: true,
  endedAt: true,
  createdAt: true,
  updatedAt: true,
};

// A subscription quickpay opened for a website product: its metadata says so, and Stripe says the platform created it
// (the seller can edit metadata on their own account, but not which application made the subscription).
export function ownWebsiteSubscription(sub) {
  if (!isWebsiteSubscriptionMeta(sub?.metadata)) return false;
  const expected = platformApplicationId();
  return Boolean(expected) && idOf(sub.application) === expected;
}

export const invoiceSubscriptionId = (invoice) =>
  idOf(invoice?.parent?.subscription_details?.subscription) ?? idOf(invoice?.subscription);

const lockRow = (tx, rowId) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`website-subscription:${rowId}`}))`;

// Role and website subscriptions live on the same seller accounts and arrive as the same Stripe events. The metadata on
// the event decides; an invoice event without it is matched to a recorded subscription, and otherwise the subscription
// itself is read from Stripe. Answers "website" or "role".
export async function subscriptionEventKind(event) {
  const object = event?.data?.object ?? {};
  const meta = event?.type?.startsWith("invoice.")
    ? object.parent?.subscription_details?.metadata ?? object.subscription_details?.metadata ?? null
    : object.metadata ?? null;
  if (isWebsiteSubscriptionMeta(meta)) return "website";
  if (meta?.quickpay) return "role";
  const subscriptionId = event?.type?.startsWith("invoice.")
    ? invoiceSubscriptionId(object)
    : event?.type?.startsWith("customer.subscription.")
      ? object.id
      : idOf(object.subscription);
  if (!subscriptionId || !event.account) return "role";
  const known = { where: { stripeSubscriptionId: subscriptionId }, select: { id: true } };
  if (await prisma.websiteSubscription.findUnique(known)) return "website";
  if (await prisma.roleSubscription.findUnique(known)) return "role";
  const sub = await getStripe().subscriptions.retrieve(subscriptionId, {}, { stripeAccount: event.account });
  return isWebsiteSubscriptionMeta(sub?.metadata) ? "website" : "role";
}

// Records a subscription quickpay has not seen yet. The website, product and seller come from the metadata, and each is
// checked against the database: the seller must own the website and be paid on this Stripe account, and the product
// must belong to the website (a deleted product is recorded without one). The price is what Stripe bills.
async function createRow(sub, account) {
  const meta = sub.metadata ?? {};
  if (typeof meta.website_id !== "string" || !meta.website_id || typeof meta.seller_id !== "string" || !meta.seller_id) return null;
  const [seller, website, button] = await Promise.all([
    prisma.user.findUnique({ where: { id: meta.seller_id }, select: { id: true, stripeAccountId: true } }),
    prisma.website.findUnique({ where: { id: meta.website_id }, select: { id: true, ownerId: true } }),
    typeof meta.button_id === "string" && meta.button_id
      ? prisma.checkoutButton.findUnique({ where: { id: meta.button_id }, select: { id: true, websiteId: true, name: true } })
      : null,
  ]);
  if (!seller || seller.stripeAccountId !== account || !website || website.ownerId !== seller.id) {
    console.error(`website subscription ${sub.id} on ${account} does not match its seller or website; not recorded`);
    return null;
  }
  const known = button && button.websiteId === website.id ? button : null;
  const fields = subscriptionFields(sub);
  if (!isCurrency(fields.currency)) {
    console.error(`website subscription ${sub.id} on ${account} has an unsupported currency; not recorded`);
    return null;
  }
  const name = known?.name ?? (typeof meta.button_name === "string" ? meta.button_name : "");
  try {
    const row = await prisma.websiteSubscription.create({
      data: {
        sellerId: seller.id,
        websiteId: website.id,
        buttonId: known?.id ?? null,
        stripeAccountId: account,
        stripeSubscriptionId: sub.id,
        productName: name.trim().slice(0, 120) || "Subscription",
        ...fields,
      },
      select: ROW_SELECT,
    });
    return { row, created: true };
  } catch (error) {
    if (error?.code !== "P2002") throw error;
    const row = await prisma.websiteSubscription.findUnique({ where: { stripeSubscriptionId: sub.id }, select: ROW_SELECT });
    return row ? { row, created: false } : null;
  }
}

async function graceDaysFor(row) {
  if (!row.buttonId) return DEFAULT_GRACE_DAYS;
  const button = await prisma.checkoutButton.findUnique({ where: { id: row.buttonId }, select: { graceDays: true } });
  return button?.graceDays ?? DEFAULT_GRACE_DAYS;
}

// The newest paid invoice carries access. Once it was refunded, or lost in a dispute, nothing covers access until the
// next paid invoice.
async function coverageRevoked(db, rowId) {
  const newest = await db.sale.findFirst({
    where: { websiteSubscriptionId: rowId },
    orderBy: { createdAt: "desc" },
    select: { refundedAt: true, disputeOutcome: true },
  });
  return Boolean(newest && (newest.refundedAt || newest.disputeOutcome === "lost"));
}

// Sends subscription.* events to the website's endpoint, each recorded once under its key.
async function announce(events, row, now) {
  if (!events.length) return [];
  const website = await prisma.website.findUnique({
    where: { id: row.websiteId },
    select: { id: true, ownerId: true, webhookUrl: true, webhookSecret: true },
  });
  if (!website || website.ownerId !== row.sellerId) return [];
  const manageUrl = website.webhookUrl ? await manageUrlFor(row.stripeAccountId) : null;
  const results = [];
  for (const item of events) {
    const result = await deliverWebhook(
      website.webhookUrl,
      websiteWebhookSecret(website),
      item.event,
      subscriptionPayload(row, { manageUrl, now, extra: item.extra ?? {} }),
      { websiteId: website.id, sellerId: website.ownerId, saleId: item.saleId ?? null, dedupeKey: `${item.event}:${item.key}` }
    );
    results.push(result);
  }
  return results;
}

// The seller's own Discord post about a subscription payment (opt-in, see lib/seller-notifications). It never throws.
async function tellSeller(kind, row, { amount, currency }) {
  await notifySubscriptionEvent({
    websiteId: row.websiteId,
    kind,
    product: row.productName,
    amount,
    currency: currency ?? row.currency,
    buyer: row.customerEmail ?? null,
  }).catch(() => {});
}

// subscription.ended, once per stretch of access: the first worker to mark the end sends it, and access that starts
// again (a late payment) clears the mark so its own end is told too.
export async function claimEnded(row, now = new Date()) {
  if (!row?.accessUntil || row.accessEndedAt || hasAccess(row, now)) return false;
  const claimed = await prisma.websiteSubscription.updateMany({
    where: { id: row.id, accessEndedAt: null, accessUntil: row.accessUntil },
    data: { accessEndedAt: now },
  });
  if (!claimed.count) return false;
  const until = new Date(row.accessUntil);
  try {
    await announce([{ event: "subscription.ended", key: `${row.stripeSubscriptionId}:${until.getTime()}` }], { ...row, accessEndedAt: now }, now);
  } catch (error) {
    // Not told: the mark is taken back so the next sweep tells it. The delivery's key keeps it from being sent twice.
    await prisma.websiteSubscription.updateMany({ where: { id: row.id, accessEndedAt: now }, data: { accessEndedAt: null } });
    throw error;
  }
  return true;
}

async function sellerDeleted(sellerId) {
  if (typeof sellerId !== "string" || !sellerId) return false;
  const seller = await prisma.user.findUnique({ where: { id: sellerId }, select: { deletedAt: true } });
  return Boolean(seller?.deletedAt);
}

// A deleted account sells nothing: a subscription still billing for it is canceled so Stripe stops charging the buyer,
// and no sale is recorded for it. A row recorded before the deletion follows the cancellation.
async function endForDeletedSeller(sub, account, row, now) {
  let ended = sub;
  if (!ENDED_STATUSES.includes(sub.status)) {
    ended = await getStripe().subscriptions.cancel(
      sub.id,
      { prorate: false, invoice_now: false },
      { stripeAccount: account, idempotencyKey: `website-subscription-deleted-seller:${sub.id}` }
    );
    console.warn(`website subscription ${sub.id} on ${account} belongs to a deleted account; canceled it`);
  }
  if (row && row.stripeAccountId === account) {
    await prisma.websiteSubscription.update({
      where: { id: row.id },
      data: { ...subscriptionFields(ended), accessUntil: nextAccessUntil({ previous: row.accessUntil, now }) },
    });
  }
}

// Mirrors one subscription from the seller's account: its status, price, period and the buyer's access, and sends the
// webhook events the change calls for. Pass `sub` to reuse a subscription just read. Answers null for subscriptions
// quickpay did not open for a website.
export async function syncWebsiteSubscription(account, subscriptionId, { now = new Date(), sub: known = null, eventId = null } = {}) {
  if (!account || !subscriptionId) return null;
  const sub = known ?? (await getStripe().subscriptions.retrieve(subscriptionId, { expand: ["customer"] }, { stripeAccount: account }));
  if (!ownWebsiteSubscription(sub)) return null;

  let row = await prisma.websiteSubscription.findUnique({ where: { stripeSubscriptionId: sub.id }, select: ROW_SELECT });
  if (await sellerDeleted(row?.sellerId ?? sub.metadata?.seller_id)) {
    await endForDeletedSeller(sub, account, row, now);
    return null;
  }
  let created = false;
  if (!row) {
    const made = await createRow(sub, account);
    row = made?.row ?? null;
    created = Boolean(made?.created);
  }
  if (!row || row.stripeAccountId !== account) return null;

  const fromStripe = stripeAccessUntil(sub, { graceDays: await graceDaysFor(row) });
  const { previous, next } = await prisma.$transaction(async (tx) => {
    await lockRow(tx, row.id);
    const before = await tx.websiteSubscription.findUnique({ where: { id: row.id }, select: ROW_SELECT });
    const fields = subscriptionFields(sub);
    const accessUntil = nextAccessUntil({ previous: before.accessUntil, fromStripe, revoked: await coverageRevoked(tx, row.id), now });
    const open = hasAccess({ status: fields.status, accessUntil }, now);
    const after = await tx.websiteSubscription.update({
      where: { id: row.id },
      data: { ...fields, accessUntil, ...(open ? { accessEndedAt: null } : {}) },
      select: ROW_SELECT,
    });
    return { previous: before, next: after };
  });

  await announce(lifecycleEvents(created ? null : previous, next, { eventId }), next, now);
  await claimEnded(next, now);
  return { row: next, sub, created };
}

async function invoicePaymentIntent(stripe, invoiceId, options) {
  const list = await stripe.invoicePayments.list({ invoice: invoiceId, status: "paid", limit: 10 }, options);
  for (const entry of list?.data ?? []) {
    const intent = idOf(entry?.payment?.payment_intent);
    if (intent) return intent;
  }
  return null;
}

// Records one paid invoice of a website subscription as one sale, once: the invoice id and the payment intent are both
// unique on sales, and the subscription's lock keeps two workers from racing past the check. A trial start (nothing
// paid) records no sale. Renewals send subscription.renewed; the first payment is told by subscription.created.
export async function recordWebsiteSubscriptionInvoice(account, invoiceRef, now = new Date()) {
  const stripe = getStripe();
  const options = { stripeAccount: account };
  const invoice = typeof invoiceRef === "string" ? await stripe.invoices.retrieve(invoiceRef, {}, options) : invoiceRef;
  if (!invoice?.id || invoice.status !== "paid") return null;
  const subscriptionId = invoiceSubscriptionId(invoice);
  if (!subscriptionId) return null;

  const synced = await syncWebsiteSubscription(account, subscriptionId, { now });
  if (!synced) return null;
  if (!(Number(invoice.amount_paid) > 0)) return null;
  const { row, sub } = synced;
  if (await prisma.sale.findUnique({ where: { invoiceId: invoice.id }, select: { id: true } })) return null;

  const paymentIntentId = await invoicePaymentIntent(stripe, invoice.id, options);
  const intent = paymentIntentId ? await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] }, options) : null;
  const refunded = intent?.latest_charge?.refunded === true;
  const currency = String(invoice.currency ?? row.currency).toUpperCase();
  const amount = fromMinorUnits(invoice.amount_paid, currency);

  let sale;
  try {
    sale = await prisma.$transaction(async (tx) => {
      await lockRow(tx, row.id);
      if (await tx.sale.findUnique({ where: { invoiceId: invoice.id }, select: { id: true } })) return null;
      if (paymentIntentId && (await tx.sale.findUnique({ where: { paymentIntentId }, select: { id: true } }))) return null;
      const website = await tx.website.findUnique({ where: { id: row.websiteId }, select: { ownerId: true } });
      return tx.sale.create({
        data: {
          sellerId: row.sellerId,
          source: "WEBSITE",
          websiteId: website?.ownerId === row.sellerId ? row.websiteId : null,
          buttonId: row.buttonId,
          itemName: row.productName,
          amount,
          currency,
          applicationFeeAmount: intent?.application_fee_amount ?? invoice.application_fee_amount ?? 0,
          customerEmail: typeof invoice.customer_email === "string" ? invoice.customer_email.slice(0, 320) : row.customerEmail,
          paymentIntentId,
          invoiceId: invoice.id,
          websiteSubscriptionId: row.id,
          delivered: true,
          deliveredAt: now,
          ...(refunded ? { refundedAt: now } : {}),
        },
        select: { id: true, createdAt: true },
      });
    });
  } catch (error) {
    if (error?.code === "P2002") return null;
    throw error;
  }
  if (!sale) return null;

  // The new sale covers access again (after a refunded invoice, say), so access is worked out once more.
  const after = await syncWebsiteSubscription(account, subscriptionId, { now, sub });
  if (refunded) {
    console.info(`invoice ${invoice.id} was already refunded when it was recorded; subscription.renewed not sent`);
    return sale;
  }
  // The sale was created just now, by this call only, so the seller hears about this payment once.
  if (invoice.billing_reason === "subscription_create") await notifySeller({ event: "sale", saleId: sale.id }).catch(() => {});
  else await tellSeller("renewed", after?.row ?? row, { amount, currency });
  if (invoice.billing_reason !== "subscription_create") {
    await announce(
      [
        {
          event: "subscription.renewed",
          key: invoice.id,
          saleId: sale.id,
          extra: {
            sale_id: sale.id,
            invoice_id: invoice.id,
            payment_intent: paymentIntentId,
            amount_paid: amount,
            invoice_url: stripeDocumentUrl(invoice.hosted_invoice_url),
            invoice_pdf: stripeDocumentUrl(invoice.invoice_pdf),
          },
        },
      ],
      after?.row ?? row,
      now
    );
  }
  return sale;
}

// A renewal that did not go through. Stripe retries it; the buyer keeps access until the grace period ends.
export async function websiteSubscriptionPaymentFailed(account, invoice, now = new Date()) {
  const subscriptionId = invoiceSubscriptionId(invoice);
  if (!subscriptionId) return;
  const synced = await syncWebsiteSubscription(account, subscriptionId, { now });
  if (!synced || invoice.billing_reason === "subscription_create") return;
  const attempt = Number(invoice.attempt_count) > 0 ? Number(invoice.attempt_count) : 1;
  const results = await announce(
    [
      {
        event: "subscription.payment_failed",
        key: `${invoice.id}:${attempt}`,
        extra: {
          invoice_id: invoice.id,
          attempt_count: attempt,
          next_payment_attempt: iso(unixDate(invoice.next_payment_attempt)),
          invoice_url: stripeDocumentUrl(invoice.hosted_invoice_url),
        },
      },
    ],
    synced.row,
    now
  );
  // A replayed event finds its delivery already recorded; only a new failed attempt reaches the seller's Discord.
  if (!results.some((result) => result?.duplicate)) {
    await tellSeller("failed", synced.row, { amount: fromMinorUnits(invoice.amount_due ?? 0, String(invoice.currency ?? synced.row.currency).toUpperCase()), currency: invoice.currency ? String(invoice.currency).toUpperCase() : null });
  }
}

// Each renewal pays the platform fee of the seller's plan at that moment, so a plan change reaches existing subscribers.
export async function syncWebsiteSubscriptionFee(account, invoice) {
  if (invoice?.status !== "draft") return;
  const subscriptionId = invoiceSubscriptionId(invoice);
  if (!subscriptionId) return;
  const row = await prisma.websiteSubscription.findUnique({
    where: { stripeSubscriptionId: subscriptionId },
    select: { sellerId: true, stripeAccountId: true },
  });
  if (!row || row.stripeAccountId !== account) return;
  const seller = await prisma.user.findUnique({ where: { id: row.sellerId }, select: { ...PLAN_FIELDS, feePercentOverride: true } });
  if (!seller) return;

  const percent = Math.round(feePercentForUser(seller) * 100) / 100;
  const stripe = getStripe();
  const options = { stripeAccount: account };
  const sub = await stripe.subscriptions.retrieve(subscriptionId, {}, options);
  if (!ownWebsiteSubscription(sub)) return;
  if (Number(sub.application_fee_percent ?? 0) !== percent) {
    await stripe.subscriptions.update(subscriptionId, { application_fee_percent: percent }, options);
  }
  const fee = applicationFee(invoice.amount_due ?? invoice.total ?? 0, percent);
  if (Number(invoice.application_fee_amount ?? 0) !== fee) {
    await stripe.invoices.update(invoice.id, { application_fee_amount: fee }, options);
  }
}

// A refund or dispute of a subscription sale changes who covers access, so the subscription is worked out again (and
// subscription.ended sent when the refunded invoice was the one giving access). Other sales are left alone.
export async function websiteSubscriptionSaleChanged(saleId, now = new Date()) {
  if (!saleId) return null;
  const sale = await prisma.sale.findUnique({ where: { id: saleId }, select: { websiteSubscriptionId: true } });
  if (!sale?.websiteSubscriptionId) return null;
  const row = await prisma.websiteSubscription.findUnique({
    where: { id: sale.websiteSubscriptionId },
    select: { stripeAccountId: true, stripeSubscriptionId: true },
  });
  if (!row) return null;
  return syncWebsiteSubscription(row.stripeAccountId, row.stripeSubscriptionId, { now });
}

// Whether a refund or dispute that arrived before its invoice was recorded belongs to a website subscription, so the
// webhook asks Stripe to send it again. A subscription not recorded yet is recorded here with that invoice.
export async function awaitedWebsiteSubscriptionPayment(paymentIntentId, account) {
  const stripe = getStripe();
  const options = { stripeAccount: account };
  const invoice = await invoiceForPayment(stripe, paymentIntentId, options).catch(() => null);
  const subscriptionId = invoiceSubscriptionId(invoice);
  if (!subscriptionId) return false;
  const known = { where: { stripeSubscriptionId: subscriptionId }, select: { id: true } };
  if (await prisma.websiteSubscription.findUnique(known)) return true;
  if (!ownWebsiteSubscription(await stripe.subscriptions.retrieve(subscriptionId, {}, options))) return false;
  await recordWebsiteSubscriptionInvoice(account, invoice);
  return Boolean(await prisma.websiteSubscription.findUnique(known));
}

// Every Connect event about website subscriptions. Answers false for events it does not handle.
export async function handleWebsiteSubscriptionEvent(event) {
  const object = event?.data?.object;
  const account = event?.account;
  if (!account || !object) return false;

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    if (object.mode !== "subscription") return false;
    const subscriptionId = idOf(object.subscription);
    if (!isWebsiteSubscriptionMeta(object.metadata) || !subscriptionId) return true;
    await syncWebsiteSubscription(account, subscriptionId);
    if (idOf(object.invoice)) await recordWebsiteSubscriptionInvoice(account, idOf(object.invoice));
    return true;
  }
  if (event.type.startsWith("customer.subscription.")) {
    await syncWebsiteSubscription(account, object.id, { eventId: typeof event.id === "string" ? event.id : null });
    return true;
  }
  if (event.type === "invoice.paid") {
    await recordWebsiteSubscriptionInvoice(account, object);
    return true;
  }
  if (event.type === "invoice.payment_failed") {
    await websiteSubscriptionPaymentFailed(account, object);
    return true;
  }
  if (event.type === "invoice.created") {
    await syncWebsiteSubscriptionFee(account, object);
    return true;
  }
  return false;
}

// Access that ran out with nothing from Stripe to say so (the grace period after a failed renewal, a cancellation at
// the period end whose event was lost) is told to the seller here. Only the database is read.
export async function sweepEndedAccess({ now = new Date(), limit = 200 } = {}) {
  const rows = await prisma.websiteSubscription.findMany({
    where: { accessEndedAt: null, accessUntil: { lte: now } },
    orderBy: { accessUntil: "asc" },
    take: limit,
    select: ROW_SELECT,
  });
  let ended = 0;
  for (const row of rows) {
    try {
      if (await claimEnded(row, now)) ended += 1;
    } catch (error) {
      console.error(`could not end access of website subscription ${row.id}:`, error?.message ?? error);
    }
  }
  return ended;
}

const LOOKBACK_MS = 3 * 24 * 60 * 60 * 1000;
const STALE_AFTER_MS = 2 * 60 * 60 * 1000;
const MAX_ACCOUNTS = 100;
const MAX_PAGES = 5;
const TURN_MS = 6 * 60 * 60 * 1000;

// The part of a list this run works on. Each run takes the next part, so entries that keep failing at the front never
// hold back the ones behind them.
export function turnOf(list, size, now) {
  if (list.length <= size) return list;
  const parts = Math.ceil(list.length / size);
  const part = Math.floor(now.getTime() / TURN_MS) % parts;
  return list.slice(part * size, (part + 1) * size);
}

async function recordPaidInvoices(stripe, account, subscriptionId, now) {
  const options = { stripeAccount: account };
  const invoices = await stripe.invoices.list({ subscription: subscriptionId, status: "paid", limit: 24 }, options);
  const paid = [...(invoices?.data ?? [])].sort((a, b) => Number(a.created ?? 0) - Number(b.created ?? 0));
  for (const invoice of paid) await recordWebsiteSubscriptionInvoice(account, invoice, now);
}

// The backstop for website subscription events that never arrived (Stripe stops retrying after three days), run daily:
// - checkouts completed in the last three days on the account of every seller with a recurring product, whose
//   subscription is not recorded, are recorded with every paid invoice, exactly as the webhooks would have;
// - subscriptions that should have renewed or ended by now (their period ended a while ago) are read back from Stripe,
//   with their paid invoices.
// Every step is idempotent, so a webhook arriving at the same time changes nothing, and nothing is trusted that Stripe
// does not say: a subscription still has to be quickpay's own and match its seller and website.
export async function reconcileWebsiteSubscriptions({ now = new Date(), limit = 25 } = {}) {
  const result = { checked: 0, recorded: 0, refreshed: 0, failed: 0, ended: 0 };
  const stripe = getStripe();

  const recurring = await prisma.checkoutButton.findMany({
    where: { interval: { not: null } },
    select: { website: { select: { ownerId: true } } },
    orderBy: { id: "asc" },
    take: 5_000,
  });
  const ownerIds = turnOf([...new Set(recurring.map((button) => button.website?.ownerId).filter(Boolean))].sort(), MAX_ACCOUNTS, now);
  const sellers = ownerIds.length
    ? await prisma.user.findMany({
        where: { id: { in: ownerIds }, deletedAt: null, stripeAccountId: { not: null } },
        select: { id: true, stripeAccountId: true },
      })
    : [];
  for (const seller of sellers) {
    if (result.recorded >= limit) break;
    const options = { stripeAccount: seller.stripeAccountId };
    try {
      let startingAfter;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const list = await stripe.checkout.sessions.list(
          {
            status: "complete",
            created: { gte: Math.floor((now.getTime() - LOOKBACK_MS) / 1000) },
            limit: 100,
            ...(startingAfter ? { starting_after: startingAfter } : {}),
          },
          options
        );
        const data = Array.isArray(list?.data) ? list.data : [];
        for (const session of data) {
          const subscriptionId = idOf(session?.subscription);
          if (session?.mode !== "subscription" || !subscriptionId || !isWebsiteSubscriptionMeta(session.metadata)) continue;
          result.checked += 1;
          if (await prisma.websiteSubscription.findUnique({ where: { stripeSubscriptionId: subscriptionId }, select: { id: true } })) continue;
          const synced = await syncWebsiteSubscription(seller.stripeAccountId, subscriptionId, { now });
          if (!synced) continue;
          await recordPaidInvoices(stripe, seller.stripeAccountId, subscriptionId, now);
          result.recorded += 1;
          console.info(`website subscription ${subscriptionId} on ${seller.stripeAccountId} was recorded from its checkout, not its webhooks`);
        }
        if (!list?.has_more || !data.length) break;
        startingAfter = data[data.length - 1].id;
      }
    } catch (error) {
      result.failed += 1;
      console.error(`could not reconcile website subscription checkouts of ${seller.id}:`, error?.code ?? error?.message ?? error);
    }
  }

  const stale = await prisma.websiteSubscription.findMany({
    where: { status: { in: BILLING_STATUSES }, currentPeriodEnd: { lt: new Date(now.getTime() - STALE_AFTER_MS) } },
    orderBy: { currentPeriodEnd: "asc" },
    take: 5_000,
    select: { id: true, stripeAccountId: true, stripeSubscriptionId: true },
  });
  for (const row of turnOf(stale, limit, now)) {
    result.checked += 1;
    try {
      const synced = await syncWebsiteSubscription(row.stripeAccountId, row.stripeSubscriptionId, { now });
      if (synced) await recordPaidInvoices(stripe, row.stripeAccountId, row.stripeSubscriptionId, now);
      result.refreshed += 1;
    } catch (error) {
      result.failed += 1;
      console.error(`could not refresh website subscription ${row.id}:`, error?.code ?? error?.message ?? error);
    }
  }
  result.ended = await sweepEndedAccess({ now });
  return result;
}
