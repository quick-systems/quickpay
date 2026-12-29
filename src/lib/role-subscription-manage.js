import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";
import { stripeLocale } from "@/lib/locales";
import { logRefundFailure, refundAlreadyDone, refundFailureMessage, refundPayment } from "@/lib/refunds";
import { creditRefunds } from "@/lib/billing-documents";
import { syncRoleSubscription } from "@/lib/role-subscription-sync";
import {
  BILLING_STATUSES,
  ENDED_STATUSES,
  SUBSCRIPTION_PRODUCT_SELECT,
  mrrByCurrency,
  serialiseSubscriptionProduct,
  subscriptionState,
} from "@/lib/role-subscriptions";

const PORTAL_VERSION = "role_subscriptions_v1";
const portalConfigurations = new Map();

// The customer portal of the seller's account, set up once per account: payment method, invoices, cancel at period end.
export async function portalConfiguration(stripe, account) {
  const cached = portalConfigurations.get(account);
  if (cached) return cached;
  const options = { stripeAccount: account };
  const list = await stripe.billingPortal.configurations.list({ active: true, limit: 100 }, options);
  let configuration = (list?.data ?? []).find((item) => item?.metadata?.quickpay === PORTAL_VERSION);
  if (!configuration) {
    configuration = await stripe.billingPortal.configurations.create(
      {
        features: {
          customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id"] },
          invoice_history: { enabled: true },
          payment_method_update: { enabled: true },
          subscription_cancel: {
            enabled: true,
            mode: "at_period_end",
            cancellation_reason: { enabled: true, options: ["too_expensive", "unused", "other"] },
          },
        },
        metadata: { quickpay: PORTAL_VERSION },
      },
      { ...options, idempotencyKey: `portal-configuration:${account}:${PORTAL_VERSION}` }
    );
  }
  portalConfigurations.set(account, configuration.id);
  return configuration.id;
}

export async function portalUrl(row, { locale = "en", returnUrl }) {
  if (!row?.stripeCustomerId || !row.stripeAccountId) return null;
  const stripe = getStripe();
  const configuration = await portalConfiguration(stripe, row.stripeAccountId);
  const session = await stripe.billingPortal.sessions.create(
    { customer: row.stripeCustomerId, configuration, return_url: returnUrl, locale: stripeLocale(locale) },
    { stripeAccount: row.stripeAccountId }
  );
  return session.url;
}

export const SUBSCRIBER_ACTIONS = ["cancel_at_period_end", "resume", "cancel_now", "refund_and_cancel"];

async function refundLatest(stripe, row) {
  const sale = await prisma.sale.findFirst({
    where: { roleSubscriptionId: row.id, paymentIntentId: { not: null }, amount: { gt: 0 } },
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

// A seller's change to one subscriber, made on the seller's Stripe account and mirrored at once.
export async function changeRoleSubscription(row, action) {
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
    await stripe.subscriptions.cancel(row.stripeSubscriptionId, {}, { ...options, idempotencyKey: `role-subscription-cancel:${row.stripeSubscriptionId}` });
  }

  const synced = await syncRoleSubscription(row.stripeAccountId, row.stripeSubscriptionId);
  return { row: synced?.row ?? row, refunded };
}

const SUBSCRIBER_SELECT = {
  id: true,
  productId: true,
  productName: true,
  sellerId: true,
  discordUserId: true,
  customerEmail: true,
  interval: true,
  amount: true,
  currency: true,
  status: true,
  cancelAtPeriodEnd: true,
  currentPeriodEnd: true,
  canceledAt: true,
  endedAt: true,
  createdAt: true,
};

const iso = (value) => (value instanceof Date ? value.toISOString() : value ?? null);

// Everything the Subscriptions tab of a server shows. Buyer emails and actions are only for the account that is paid.
export async function guildSubscriptions(guildId, userId) {
  const [products, rows, billing, live] = await Promise.all([
    prisma.roleSubscriptionProduct.findMany({ where: { guildId }, orderBy: { createdAt: "asc" }, select: SUBSCRIPTION_PRODUCT_SELECT }),
    prisma.roleSubscription.findMany({ where: { guildId }, orderBy: { createdAt: "desc" }, take: 200, select: SUBSCRIBER_SELECT }),
    prisma.roleSubscription.findMany({
      where: { guildId, status: { in: BILLING_STATUSES } },
      select: { interval: true, amount: true, currency: true, status: true },
    }),
    prisma.roleSubscription.groupBy({
      by: ["productId"],
      where: { guildId, status: { in: BILLING_STATUSES } },
      _count: { _all: true },
    }),
  ]);
  const paid = rows.length
    ? await prisma.sale.groupBy({
        by: ["roleSubscriptionId"],
        where: { roleSubscriptionId: { in: rows.map((row) => row.id) }, refundedAt: null },
        _sum: { amount: true },
        _count: { _all: true },
      })
    : [];
  const liveCount = new Map(live.map((entry) => [entry.productId, entry._count._all]));
  const paidBy = new Map(paid.map((entry) => [entry.roleSubscriptionId, entry]));

  return {
    products: products.map((product) => ({ ...serialiseSubscriptionProduct(product), subscribers: liveCount.get(product.id) ?? 0 })),
    subscribers: rows.map((row) => {
      const mine = row.sellerId === userId;
      const totals = paidBy.get(row.id);
      return {
        id: row.id,
        productId: row.productId,
        product: row.productName,
        discordUserId: row.discordUserId,
        email: mine ? row.customerEmail : null,
        interval: row.interval,
        amount: Number(row.amount),
        currency: row.currency,
        status: row.status,
        state: subscriptionState(row),
        cancelAtPeriodEnd: row.cancelAtPeriodEnd,
        currentPeriodEnd: iso(row.currentPeriodEnd),
        canceledAt: iso(row.canceledAt),
        endedAt: iso(row.endedAt),
        createdAt: iso(row.createdAt),
        payments: totals?._count?._all ?? 0,
        paidTotal: Number(totals?._sum?.amount ?? 0),
        canManage: mine,
      };
    }),
    mrr: mrrByCurrency(billing.map((row) => ({ ...row, amount: Number(row.amount) }))),
  };
}
