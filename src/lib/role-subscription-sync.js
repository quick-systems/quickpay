import { prisma } from "@/lib/prisma";
import { getStripe, platformApplicationId } from "@/lib/stripe";
import { applicationFee, feePercentForUser } from "@/lib/fees";
import { PLAN_FIELDS } from "@/lib/plans";
import { notifyGuild } from "@/lib/notify";
import { fromMinorUnits, isCurrency } from "@/lib/currencies";
import { lockRoleStack } from "@/lib/deliveries";
import { invoiceForPayment } from "@/lib/billing-documents";
import { markCheckout } from "@/lib/pay-link";
import {
  DEFAULT_GRACE_DAYS,
  ROLE_SUBSCRIPTION,
  SUBSCRIPTION_PRODUCT_PREFIX,
  roleEndFor,
  subscriptionPeriod,
  subscriptionPrice,
} from "@/lib/role-subscriptions";

const idOf = (value) => (typeof value === "string" ? value : value?.id ?? null);

const unixDate = (value) => {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null;
};

const shortText = (value, max = 64) => (typeof value === "string" && value ? value.slice(0, max) : null);

export const ROW_SELECT = {
  id: true,
  productId: true,
  guildId: true,
  sellerId: true,
  stripeAccountId: true,
  stripeSubscriptionId: true,
  stripeCustomerId: true,
  discordUserId: true,
  productName: true,
  grantRoleId: true,
  interval: true,
  amount: true,
  currency: true,
  status: true,
  cancelAtPeriodEnd: true,
  currentPeriodEnd: true,
  payLinkId: true,
};

export function ownSubscription(sub) {
  if (sub?.metadata?.quickpay !== ROLE_SUBSCRIPTION) return false;
  const expected = platformApplicationId();
  return Boolean(expected) && idOf(sub.application) === expected;
}

export const invoiceSubscriptionId = (invoice) =>
  idOf(invoice?.parent?.subscription_details?.subscription) ?? idOf(invoice?.subscription);

const stackOf = (row) => ({ guildId: row.guildId, discordUserId: row.discordUserId, grantRoleId: row.grantRoleId });

function stateFields(sub) {
  const { end } = subscriptionPeriod(sub);
  const customer = sub.customer && typeof sub.customer === "object" && !sub.customer.deleted ? sub.customer : null;
  return {
    status: shortText(sub.status) ?? "incomplete",
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end || sub.cancel_at),
    currentPeriodEnd: end,
    canceledAt: unixDate(sub.canceled_at),
    endedAt: unixDate(sub.ended_at),
    ...(idOf(sub.customer) ? { stripeCustomerId: idOf(sub.customer) } : {}),
    ...(shortText(customer?.email, 320) ? { customerEmail: shortText(customer.email, 320) } : {}),
  };
}

async function createRow(sub, account) {
  const meta = sub.metadata ?? {};
  const discordUserId = /^\d{5,25}$/.test(meta.discord_user_id ?? "") ? meta.discord_user_id : null;
  if (!discordUserId || !meta.guild_id || !meta.seller_id) return null;

  // The seller can edit a subscription's metadata on their own account, so the server, product and buyer come from
  // the checkout quickpay opened (its pay link), never from the metadata alone.
  const link = typeof meta.pay_link_id === "string" && meta.pay_link_id
    ? await prisma.payLink.findUnique({
        where: { id: meta.pay_link_id },
        select: { guildId: true, sellerId: true, productId: true, discordUserId: true },
      })
    : null;
  if (
    !link ||
    link.guildId !== meta.guild_id ||
    link.sellerId !== meta.seller_id ||
    link.discordUserId !== discordUserId ||
    (link.productId ?? null) !== (meta.product_id || null)
  ) {
    console.error(`role subscription ${sub.id} on ${account} does not match the checkout quickpay opened; not recorded`);
    return null;
  }

  const [seller, guild, product] = await Promise.all([
    prisma.user.findUnique({ where: { id: meta.seller_id }, select: { id: true, stripeAccountId: true } }),
    prisma.guild.findUnique({ where: { id: meta.guild_id }, select: { id: true } }),
    meta.product_id
      ? prisma.roleSubscriptionProduct.findUnique({
          where: { id: meta.product_id },
          select: { id: true, guildId: true, name: true, grantRoleId: true },
        })
      : null,
  ]);
  if (!seller || seller.stripeAccountId !== account || !guild) {
    console.error(`role subscription ${sub.id} on ${account} does not match its seller or server; not recorded`);
    return null;
  }
  const known = product && product.guildId === guild.id ? product : null;
  const grantRoleId = known?.grantRoleId ?? (/^\d{5,25}$/.test(meta.role_id ?? "") ? meta.role_id : null);
  const { interval, amount, currency } = subscriptionPrice(sub);
  if (!grantRoleId || !isCurrency(currency)) {
    console.error(`role subscription ${sub.id} on ${account} has no role or an unsupported currency; not recorded`);
    return null;
  }

  try {
    return await prisma.roleSubscription.create({
      data: {
        productId: known?.id ?? null,
        guildId: guild.id,
        sellerId: seller.id,
        stripeAccountId: account,
        stripeSubscriptionId: sub.id,
        discordUserId,
        productName: shortText(known?.name ?? meta.product_name, 80) ?? "Subscription",
        grantRoleId,
        interval,
        amount,
        currency,
        payLinkId: shortText(meta.pay_link_id) ?? null,
        ...stateFields(sub),
      },
      select: ROW_SELECT,
    });
  } catch (error) {
    if (error?.code !== "P2002") throw error;
    return prisma.roleSubscription.findUnique({ where: { stripeSubscriptionId: sub.id }, select: ROW_SELECT });
  }
}

// The newest paid invoice carries the role until `end`, and older invoices never outlast it. When the newest one
// was refunded or lost, nothing covers the role until the next paid invoice.
async function setRoleEnd(tx, rowId, end, now) {
  const newest = await tx.sale.findFirst({
    where: { roleSubscriptionId: rowId },
    orderBy: { createdAt: "desc" },
    select: { id: true, refundedAt: true, roleRemovedAt: true, disputeOutcome: true },
  });
  if (!newest) return;
  const covers = !newest.refundedAt && !newest.roleRemovedAt && newest.disputeOutcome !== "lost";
  const cap = covers && end > now ? end : now;
  await tx.sale.updateMany({
    where: {
      roleSubscriptionId: rowId,
      id: { not: newest.id },
      roleRemovedAt: null,
      OR: [{ roleExpiresAt: null }, { roleExpiresAt: { gt: cap } }],
    },
    data: { roleExpiresAt: cap },
  });
  if (covers) await tx.sale.updateMany({ where: { id: newest.id, roleRemovedAt: null, refundedAt: null }, data: { roleExpiresAt: end } });
}

async function graceDaysFor(row) {
  if (!row.productId) return DEFAULT_GRACE_DAYS;
  const product = await prisma.roleSubscriptionProduct.findUnique({ where: { id: row.productId }, select: { graceDays: true } });
  return product?.graceDays ?? DEFAULT_GRACE_DAYS;
}

export async function applyRoleEnd(row, sub, now = new Date()) {
  const end = roleEndFor(sub, { graceDays: await graceDaysFor(row), now });
  await prisma.$transaction(async (tx) => {
    await lockRoleStack(tx, stackOf(row));
    await setRoleEnd(tx, row.id, end, now);
  });
  return end;
}

const ENDED_SUBSCRIPTION = new Set(["canceled", "incomplete_expired"]);

async function sellerDeleted(sellerId) {
  if (typeof sellerId !== "string" || !sellerId) return false;
  const seller = await prisma.user.findUnique({ where: { id: sellerId }, select: { deletedAt: true } });
  return Boolean(seller?.deletedAt);
}

// A deleted account sells nothing. A subscription that was still being paid for when the seller deleted their account
// (an open checkout, or one that completed while the deletion ran) is canceled so Stripe stops billing the buyer, and
// no sale is recorded for it. A row recorded before the deletion follows the cancellation, so its role ends.
async function endForDeletedSeller(sub, account, row, now) {
  let ended = sub;
  if (!ENDED_SUBSCRIPTION.has(sub.status)) {
    ended = await getStripe().subscriptions.cancel(
      sub.id,
      { prorate: false, invoice_now: false },
      { stripeAccount: account, idempotencyKey: `role-subscription-deleted-seller:${sub.id}` }
    );
    console.warn(`role subscription ${sub.id} on ${account} belongs to a deleted account; canceled it`);
  }
  if (row && row.stripeAccountId === account) {
    const updated = await prisma.roleSubscription.update({ where: { id: row.id }, data: stateFields(ended), select: ROW_SELECT });
    await applyRoleEnd(updated, ended, now);
  }
}

// Mirrors one subscription from the seller's account and moves its role end to match. Answers null for
// subscriptions quickpay did not create.
export async function syncRoleSubscription(account, subscriptionId, now = new Date()) {
  if (!account || !subscriptionId) return null;
  const sub = await getStripe().subscriptions.retrieve(subscriptionId, { expand: ["customer"] }, { stripeAccount: account });
  if (!ownSubscription(sub)) return null;

  let row = await prisma.roleSubscription.findUnique({ where: { stripeSubscriptionId: sub.id }, select: ROW_SELECT });
  if (await sellerDeleted(row?.sellerId ?? sub.metadata?.seller_id)) {
    await endForDeletedSeller(sub, account, row, now);
    return null;
  }
  if (!row) row = await createRow(sub, account);
  if (!row || row.stripeAccountId !== account) return null;

  row = await prisma.roleSubscription.update({ where: { id: row.id }, data: stateFields(sub), select: ROW_SELECT });
  await applyRoleEnd(row, sub, now);
  return { row, sub };
}

async function invoicePaymentIntent(stripe, invoiceId, options) {
  const list = await stripe.invoicePayments.list({ invoice: invoiceId, status: "paid", limit: 10 }, options);
  for (const entry of list?.data ?? []) {
    const intent = idOf(entry?.payment?.payment_intent);
    if (intent) return intent;
  }
  return null;
}

// Records one paid invoice of a role subscription as a sale, which the bot delivers like a purchase. A renewal
// while the role is still held is delivered without a DM.
export async function recordRoleSubscriptionInvoice(account, invoiceRef, now = new Date()) {
  const stripe = getStripe();
  const options = { stripeAccount: account };
  const invoice = typeof invoiceRef === "string" ? await stripe.invoices.retrieve(invoiceRef, {}, options) : invoiceRef;
  if (!invoice?.id || invoice.status !== "paid") return null;
  const subscriptionId = invoiceSubscriptionId(invoice);
  if (!subscriptionId) return null;

  const synced = await syncRoleSubscription(account, subscriptionId, now);
  if (!synced) return null;
  const { row, sub } = synced;
  if (await prisma.sale.findUnique({ where: { invoiceId: invoice.id }, select: { id: true } })) return null;

  const paymentIntentId = Number(invoice.amount_paid) > 0 ? await invoicePaymentIntent(stripe, invoice.id, options) : null;
  const intent = paymentIntentId
    ? await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] }, options)
    : null;
  const refunded = intent?.latest_charge?.refunded === true;
  const currency = String(invoice.currency ?? row.currency).toUpperCase();
  const end = roleEndFor(sub, { graceDays: await graceDaysFor(row), now });

  let created;
  try {
    created = await prisma.$transaction(async (tx) => {
      await lockRoleStack(tx, stackOf(row));
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`role-subscription:${row.id}`}))`;
      if (await tx.sale.findUnique({ where: { invoiceId: invoice.id }, select: { id: true } })) return null;
      if (paymentIntentId && (await tx.sale.findUnique({ where: { paymentIntentId }, select: { id: true } }))) return null;

      const previous = await tx.sale.findFirst({ where: { roleSubscriptionId: row.id }, select: { id: true } });
      const sale = await tx.sale.create({
        data: {
          sellerId: row.sellerId,
          source: "GUILD",
          guildId: row.guildId,
          productId: row.productId,
          itemName: row.productName,
          amount: fromMinorUnits(invoice.amount_paid ?? 0, currency),
          currency,
          applicationFeeAmount: intent?.application_fee_amount ?? invoice.application_fee_amount ?? 0,
          customerEmail: shortText(invoice.customer_email, 320),
          paymentIntentId,
          invoiceId: invoice.id,
          discordUserId: row.discordUserId,
          grantRoleId: row.grantRoleId,
          roleSubscriptionId: row.id,
          payLinkId: previous ? null : row.payLinkId,
          delivered: false,
          roleExpiresAt: refunded ? null : end,
          ...(refunded ? { refundedAt: now } : {}),
        },
        select: { id: true },
      });
      await setRoleEnd(tx, row.id, end, now);
      return { sale, first: !previous };
    });
  } catch (error) {
    if (error?.code === "P2002") return null;
    throw error;
  }
  if (!created) return null;

  if (refunded) {
    console.info(`invoice ${invoice.id} was already refunded when it was recorded; nothing is delivered`);
    return created;
  }
  const price = `${Number(row.amount).toFixed(currency === "JPY" ? 0 : 2)} ${row.currency} a ${row.interval}`;
  await notifyGuild(row.guildId, "paymentSuccess", created.first
    ? { title: "New subscriber", description: `Someone subscribed to **${row.productName}** for ${price}.`, color: "success" }
    : { title: "Subscription renewed", description: `A **${row.productName}** subscription renewed for ${price}.`, color: "success" });
  return created;
}

export async function roleSubscriptionPaymentFailed(account, invoice) {
  const subscriptionId = invoiceSubscriptionId(invoice);
  if (!subscriptionId) return;
  const synced = await syncRoleSubscription(account, subscriptionId);
  if (!synced || invoice.billing_reason === "subscription_create" || Number(invoice.attempt_count) > 1) return;
  await notifyGuild(synced.row.guildId, "paymentFailed", {
    title: "Subscription payment failed",
    description:
      `A renewal of **${synced.row.productName}** did not go through. Stripe retries it, ` +
      "and the subscriber keeps the role until the grace period ends.",
    color: "failure",
  });
}

// Each renewal pays the platform fee of the seller's plan at that moment, so a plan change reaches existing subscribers.
export async function syncRoleSubscriptionFee(account, invoice) {
  if (invoice?.status !== "draft") return;
  const subscriptionId = invoiceSubscriptionId(invoice);
  if (!subscriptionId) return;
  const row = await prisma.roleSubscription.findUnique({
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
  if (!ownSubscription(sub)) return;
  if (Number(sub.application_fee_percent ?? 0) !== percent) {
    await stripe.subscriptions.update(subscriptionId, { application_fee_percent: percent }, options);
  }
  const fee = applicationFee(invoice.amount_due ?? invoice.total ?? 0, percent);
  if (Number(invoice.application_fee_amount ?? 0) !== fee) {
    await stripe.invoices.update(invoice.id, { application_fee_amount: fee }, options);
  }
}

// Whether a refund or dispute that arrived before its invoice was recorded belongs to a role subscription that is
// recorded, so the webhook asks Stripe to send it again later. A subscription nobody recorded yet (its events all
// failed) is recorded here, with the invoice the payment belongs to, so the retry finds the sale. One that cannot be
// matched to its checkout is never recorded: waiting for it would only answer Stripe with errors for days.
export async function awaitedRoleSubscriptionPayment(paymentIntentId, account) {
  const stripe = getStripe();
  const options = { stripeAccount: account };
  const invoice = await invoiceForPayment(stripe, paymentIntentId, options).catch(() => null);
  const subscriptionId = invoiceSubscriptionId(invoice);
  if (!subscriptionId) return false;
  const known = { where: { stripeSubscriptionId: subscriptionId }, select: { id: true } };
  if (await prisma.roleSubscription.findUnique(known)) return true;
  if (!ownSubscription(await stripe.subscriptions.retrieve(subscriptionId, {}, options))) return false;
  await recordRoleSubscriptionInvoice(account, invoice);
  return Boolean(await prisma.roleSubscription.findUnique(known));
}

const RECONCILE_WINDOW_MS = 35 * 24 * 60 * 60 * 1000;
const RECONCILE_PAGE = 200;
const RECONCILE_SCAN_LIMIT = 2_000;

// The closed role subscription checkouts that have no recorded subscription, oldest first: the ones whose webhooks
// never arrived. A checkout is closed once its pay link expires (the link expires with its Checkout Session).
async function unrecordedCheckouts(now, limit) {
  const found = [];
  let cursor = null;
  for (let scanned = 0; scanned < RECONCILE_SCAN_LIMIT && found.length < limit; scanned += RECONCILE_PAGE) {
    const links = await prisma.payLink.findMany({
      where: {
        productId: { startsWith: SUBSCRIPTION_PRODUCT_PREFIX },
        status: { in: ["PENDING", "CANCELED"] },
        expiresAt: { lt: now, gt: new Date(now.getTime() - RECONCILE_WINDOW_MS) },
        sellerId: { not: null },
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      select: { id: true, sessionId: true, sellerId: true },
      orderBy: { id: "asc" },
      take: RECONCILE_PAGE,
    });
    if (!links.length) break;
    cursor = links.at(-1).id;
    const recorded = await prisma.roleSubscription.findMany({
      where: { payLinkId: { in: links.map((link) => link.id) } },
      select: { payLinkId: true },
    });
    const done = new Set(recorded.map((row) => row.payLinkId));
    found.push(...links.filter((link) => !done.has(link.id)));
    if (links.length < RECONCILE_PAGE) break;
  }
  return found.slice(0, limit);
}

// The backstop for a role subscription checkout whose webhooks never arrived (Stripe stops retrying after three
// days): each closed checkout without a recorded subscription is read back from Stripe on the seller's account. A
// completed one has its subscription recorded and every paid invoice delivered, exactly as the webhooks would have
// (each step is idempotent, so a webhook arriving at the same time changes nothing); an expired one is marked expired.
// Nothing trusts the pay link alone: the subscription still has to be quickpay's own and match the link it names.
// A checkout that cannot be recorded is asked about again on later runs for 35 days, then left to its own webhooks.
export async function reconcileRoleSubscriptionCheckouts({ now = new Date(), limit = 25 } = {}) {
  const result = { checked: 0, recorded: 0, expired: 0, failed: 0 };
  const links = await unrecordedCheckouts(now, limit);
  if (!links.length) return result;
  const sellers = await prisma.user.findMany({
    where: { id: { in: [...new Set(links.map((link) => link.sellerId))] } },
    select: { id: true, stripeAccountId: true },
  });
  const accountOf = new Map(sellers.map((seller) => [seller.id, seller.stripeAccountId]));
  const stripe = getStripe();

  for (const link of links) {
    const account = accountOf.get(link.sellerId);
    if (!account) continue;
    result.checked += 1;
    try {
      const options = { stripeAccount: account };
      const session = await stripe.checkout.sessions.retrieve(link.sessionId, {}, options);
      if (session?.status === "expired") {
        if (await markCheckout({ id: link.id }, "EXPIRED")) result.expired += 1;
        continue;
      }
      const subscriptionId = idOf(session?.subscription);
      if (session?.status !== "complete" || session.mode !== "subscription" || !subscriptionId) continue;
      if (session.metadata?.quickpay !== ROLE_SUBSCRIPTION || session.metadata?.pay_link_id !== link.id) continue;

      const synced = await syncRoleSubscription(account, subscriptionId, now);
      if (!synced) continue;
      const invoices = await stripe.invoices.list({ subscription: subscriptionId, status: "paid", limit: 24 }, options);
      const paid = [...(invoices?.data ?? [])].sort((a, b) => Number(a.created ?? 0) - Number(b.created ?? 0));
      for (const invoice of paid) await recordRoleSubscriptionInvoice(account, invoice, now);
      result.recorded += 1;
      console.info(`role subscription ${subscriptionId} on ${account} was recorded from its checkout, not its webhooks`);
    } catch (error) {
      result.failed += 1;
      console.error(`could not reconcile role subscription checkout ${link.id}:`, error?.code ?? error?.message ?? error);
    }
  }
  return result;
}

// Every Connect event about role subscriptions. Answers false for events it does not handle.
export async function handleRoleSubscriptionEvent(event) {
  const object = event?.data?.object;
  const account = event?.account;
  if (!account || !object) return false;

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    if (object.mode !== "subscription") return false;
    const subscriptionId = idOf(object.subscription);
    if (object.metadata?.quickpay !== ROLE_SUBSCRIPTION || !subscriptionId) return true;
    await syncRoleSubscription(account, subscriptionId);
    if (idOf(object.invoice)) await recordRoleSubscriptionInvoice(account, idOf(object.invoice));
    return true;
  }
  if (event.type.startsWith("customer.subscription.")) {
    await syncRoleSubscription(account, object.id);
    return true;
  }
  if (event.type === "invoice.paid") {
    await recordRoleSubscriptionInvoice(account, object);
    return true;
  }
  if (event.type === "invoice.payment_failed") {
    await roleSubscriptionPaymentFailed(account, object);
    return true;
  }
  if (event.type === "invoice.created") {
    await syncRoleSubscriptionFee(account, object);
    return true;
  }
  return false;
}
