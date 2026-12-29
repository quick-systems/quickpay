import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";
import { logRefundFailure, refundAlreadyDone, refundFailureMessage, refundPayment } from "@/lib/refunds";
import { creditRefunds } from "@/lib/billing-documents";
import { syncWebsiteSubscription } from "@/lib/website-subscription-sync";
import { ENDED_STATUSES, accessOf, mrrByCurrency, websiteSubscriptionState } from "@/lib/website-subscriptions";

export const SUBSCRIBER_ACTIONS = Object.freeze(["cancel_at_period_end", "resume", "cancel_now", "refund_and_cancel"]);
// Every subscriber action changes what a buyer pays or gets back, so it needs the team permission refunds need
// (owner and admin). Seeing subscribers needs sales.view.
export const SUBSCRIBER_PERMISSION = "sales.refund";

async function refundLatest(stripe, row) {
  const sale = await prisma.sale.findFirst({
    where: { websiteSubscriptionId: row.id, paymentIntentId: { not: null }, amount: { gt: 0 } },
    orderBy: { createdAt: "desc" },
    select: { id: true, paymentIntentId: true, refundedAt: true },
  });
  // Only the newest payment: when it was refunded already, the one before it is not the seller's to lose by surprise.
  if (!sale || sale.refundedAt) return { refunded: null };
  try {
    await refundPayment(stripe, {
      paymentIntentId: sale.paymentIntentId,
      stripeAccount: row.stripeAccountId,
      idempotencyKey: `sale-refund-${sale.id}`,
    });
  } catch (error) {
    if (!refundAlreadyDone(error)) {
      logRefundFailure(error, sale.id);
      return { error: refundFailureMessage(error) };
    }
  }
  await creditRefunds(stripe, { paymentIntentId: sale.paymentIntentId, stripeAccount: row.stripeAccountId }).catch((error) =>
    console.error(`credit note for sale ${sale.id} failed:`, error?.code ?? error?.message ?? error)
  );
  return { refunded: sale.id };
}

// A seller's change to one subscriber, made on the seller's Stripe account and mirrored at once. The refund itself is
// recorded from its charge.refunded event, like every other refund.
export async function changeWebsiteSubscription(row, action) {
  if (!SUBSCRIBER_ACTIONS.includes(action)) return { error: "Unknown action", status: 400 };
  if (ENDED_STATUSES.includes(row.status)) return { error: "This subscription has already ended.", status: 409 };
  const stripe = getStripe();
  const options = { stripeAccount: row.stripeAccountId };
  let refunded = null;

  if (action === "cancel_at_period_end") {
    await stripe.subscriptions.update(row.stripeSubscriptionId, { cancel_at_period_end: true }, options);
  } else if (action === "resume") {
    const sub = await stripe.subscriptions.retrieve(row.stripeSubscriptionId, {}, options);
    await stripe.subscriptions.update(
      row.stripeSubscriptionId,
      sub.cancel_at && !sub.cancel_at_period_end ? { cancel_at: "" } : { cancel_at_period_end: false },
      options
    );
  } else {
    if (action === "refund_and_cancel") {
      const result = await refundLatest(stripe, row);
      if (result.error) return { error: result.error, status: 502 };
      refunded = result.refunded;
    }
    await stripe.subscriptions.cancel(
      row.stripeSubscriptionId,
      {},
      { ...options, idempotencyKey: `website-subscription-cancel:${row.stripeSubscriptionId}` }
    );
  }

  const synced = await syncWebsiteSubscription(row.stripeAccountId, row.stripeSubscriptionId);
  return { row: synced?.row ?? row, refunded };
}

const LIST_SELECT = {
  id: true,
  buttonId: true,
  productName: true,
  stripeCustomerId: true,
  customerEmail: true,
  interval: true,
  amount: true,
  currency: true,
  status: true,
  trialEnd: true,
  cancelAtPeriodEnd: true,
  currentPeriodEnd: true,
  accessUntil: true,
  canceledAt: true,
  endedAt: true,
  createdAt: true,
};

const iso = (value) => (value instanceof Date ? value.toISOString() : value ?? null);

// Everything the Subscribers page of a website shows: the newest 200 subscribers, payments per subscriber and MRR.
export async function websiteSubscribers(websiteId, sellerId, now = new Date()) {
  const where = { websiteId, sellerId };
  const [rows, billing] = await Promise.all([
    prisma.websiteSubscription.findMany({ where, orderBy: { createdAt: "desc" }, take: 200, select: LIST_SELECT }),
    prisma.websiteSubscription.findMany({
      where: { ...where, status: { in: ["active", "past_due"] } },
      select: { interval: true, amount: true, currency: true, status: true },
    }),
  ]);
  const paid = rows.length
    ? await prisma.sale.groupBy({
        by: ["websiteSubscriptionId"],
        where: { websiteSubscriptionId: { in: rows.map((row) => row.id) }, refundedAt: null },
        _sum: { amount: true },
        _count: { _all: true },
      })
    : [];
  const paidBy = new Map(paid.map((entry) => [entry.websiteSubscriptionId, entry]));
  return {
    subscribers: rows.map((row) => {
      const totals = paidBy.get(row.id);
      return {
        id: row.id,
        buttonId: row.buttonId,
        product: row.productName,
        email: row.customerEmail,
        interval: row.interval,
        amount: Number(row.amount),
        currency: row.currency,
        status: row.status,
        state: websiteSubscriptionState(row, now),
        access: accessOf(row, now),
        trialEnd: iso(row.trialEnd),
        cancelAtPeriodEnd: row.cancelAtPeriodEnd,
        currentPeriodEnd: iso(row.currentPeriodEnd),
        accessUntil: iso(row.accessUntil),
        endedAt: iso(row.endedAt ?? row.canceledAt),
        createdAt: iso(row.createdAt),
        payments: totals?._count?._all ?? 0,
        paidTotal: Number(totals?._sum?.amount ?? 0),
        hasCustomer: Boolean(row.stripeCustomerId),
      };
    }),
    mrr: mrrByCurrency(billing.map((row) => ({ ...row, amount: Number(row.amount) }))),
  };
}
