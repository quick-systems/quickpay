import { prisma } from "@/lib/prisma";
import {
  constructWebhookEvent,
  getStripe,
  isStripeConfigured,
  isWebhookConfigured,
  platformApplicationId,
} from "@/lib/stripe";
import { notifyGuild } from "@/lib/notify";
import { deliverWebhook } from "@/lib/deliver-webhook";
import { markCheckout, releaseCheckout } from "@/lib/pay-link";
import { fromMinorUnits } from "@/lib/currencies";
import { claimCodeForSale, CODE_PENDING, LIMIT_EXCEEDED, OUT_OF_CODES } from "@/lib/product-codes";
import { DISPUTE_RELEASED, lockRoleStack } from "@/lib/deliveries";
import { ACTIVE_SUBSCRIPTION, planOfSubscription, subscriptionApp } from "@/lib/plan-billing";
import { ensureIssuerFooter, issuerFooter } from "@/lib/issuer";
import { creditRefunds, invoiceApp, paymentDocuments, stripeDocumentUrl } from "@/lib/billing-documents";
import { awaitedRoleSubscriptionPayment, handleRoleSubscriptionEvent } from "@/lib/role-subscription-sync";
import { extendHold, recordCommerce, releaseHold, saleDiscountFields, syncReferralRefund, syncReferralReversal } from "@/lib/commerce";
import { announceTip } from "@/lib/tip-feed";
import { tipCreate } from "@/lib/tip-text";
import { parseTipAmount, tipSettingsOf } from "@/lib/tip-input";

const DAY_MS = 24 * 60 * 60 * 1000;
const REVERSAL_RETRY_MS = 3 * DAY_MS;
const DELAYED_HOLD_MS = 14 * DAY_MS;

const eventAge = (event) => (event?.created ? Date.now() - event.created * 1000 : 0);

const chargeOf = (intent) => (intent?.latest_charge && typeof intent.latest_charge === "object" ? intent.latest_charge : null);

const CLOSED_DISPUTE = new Set(["won", "lost", "warning_closed"]);

async function chargeDisputes(intent, account) {
  const charge = chargeOf(intent);
  if (!charge?.id || charge.disputed !== true) return [];
  const list = await getStripe().disputes.list({ charge: charge.id, limit: 100 }, { stripeAccount: account });
  return (list?.data ?? []).filter((dispute) => typeof dispute?.id === "string" && dispute.id);
}

const fullyRefunded = (intent) =>
  Boolean(intent?.latest_charge && typeof intent.latest_charge === "object" && intent.latest_charge.refunded === true);

const sameAmount = (a, b) => Math.round(Number(a) * 100) === Math.round(Number(b) * 100);

const lockSale = (tx, saleId) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`sale:${saleId}`}))`;

function fromPlatform(intent) {
  const application = typeof intent?.application === "string" ? intent.application : intent?.application?.id;
  if (!application) return false;
  const expected = platformApplicationId();
  return Boolean(expected) && application === expected;
}

const idOf = (value) => (typeof value === "string" ? value : value?.id ?? null);

const shortText = (value) => (typeof value === "string" && value ? value.slice(0, 64) : null);

function applicationMissing(event) {
  console.error(
    `STRIPE_CONNECT_APPLICATION_ID is not set, so ${event.type} ${event.id ?? ""} was not recorded. ` +
      "Set it and Stripe will retry this event."
  );
  return new Response("Payments are not configured", { status: 500 });
}

const ROLE_SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.created",
  "invoice.paid",
  "invoice.payment_failed",
]);

const codeRef = (link, meta) =>
  link ? { codeId: link.codeId, holder: link.id } : { codeId: meta.code_id || null, holder: meta.pay_link_id || null };

export async function POST(request) {
  if (!isStripeConfigured()) return new Response("Payments are not configured", { status: 503 });
  if (!isWebhookConfigured()) return new Response("Webhook secret missing", { status: 503 });

  const signature = request.headers.get("stripe-signature");
  const payload = await request.text();

  let event;
  try {
    event = constructWebhookEvent(payload, signature);
  } catch (error) {
    console.error("webhook signature check failed:", error.message);
    return new Response("Invalid signature", { status: 400 });
  }

  try {
    if (event.account && ROLE_SUBSCRIPTION_EVENTS.has(event.type)) {
      if (!platformApplicationId()) return applicationMissing(event);
      await handleRoleSubscriptionEvent(event);
    } else if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      const session = event.data.object;
      if (session.payment_status === "paid" || session.payment_status === "no_payment_required") {
        if (session.mode === "subscription" && event.account) {
          if (!platformApplicationId()) return applicationMissing(event);
          await handleRoleSubscriptionEvent(event);
        } else if (session.mode === "subscription") await handleSubscriptionStart(event);
        else if (session.mode === "payment") {
          if (event.account && !platformApplicationId()) return applicationMissing(event);
          await recordSale(event);
        }
      } else if (session.mode === "payment" && event.account && session.metadata?.website_id && session.metadata?.discount_code_id) {
        await extendHold(prisma, session.id, new Date(Date.now() + DELAYED_HOLD_MS));
      }
    } else if (
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      await handleSubscriptionChange(event);
    } else if (event.type === "checkout.session.expired") {
      await handleExpired(event);
    } else if (event.type === "checkout.session.async_payment_failed") {
      await handleFailed(event);
    } else if (event.type === "charge.refunded") {
      await handleRefund(event);
    } else if (event.type === "charge.dispute.created" || event.type === "charge.dispute.updated") {
      await handleDisputeOpen(event);
    } else if (event.type === "charge.dispute.closed") {
      await handleDisputeClosed(event);
    }
  } catch (error) {
    console.error(`handling ${event.type} failed:`, error);
    return new Response("Handler failed", { status: 500 });
  }

  return Response.json({ received: true });
}

async function recordSale(event) {
  const session = event.data.object;
  const meta = session.metadata ?? {};
  const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : null;
  if (!event.account || !paymentIntentId) return;

  if (paymentIntentId) {
    const existing = await prisma.sale.findUnique({
      where: { paymentIntentId },
      select: { id: true, guildId: true },
    });
    if (existing) {
      if (existing.guildId) {
        const link = await prisma.payLink.findUnique({
          where: { sessionId: session.id },
          select: { id: true, codeId: true },
        });
        await attachCode(existing.id, codeRef(link, meta));
      }
      return;
    }
  }

  const currency = (session.currency ?? "pln").toUpperCase();
  const amount = fromMinorUnits(session.amount_total, currency);
  const customerEmail = session.customer_details?.email ?? null;

  if (meta.website_id) {
    const website = await websiteTarget(meta, event.account);
    if (!website) return;

    const intent = await getStripe().paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] }, {
      stripeAccount: event.account,
    });
    if (!fromPlatform(intent)) return;
    const refunded = fullyRefunded(intent);
    const disputes = refunded ? [] : await chargeDisputes(intent, event.account);
    const commerce = meta.discount_code_id || meta.affiliate_id
      ? (tx, created) =>
          recordCommerce(tx, {
            sale: created,
            meta,
            sessionId: session.id,
            sellerId: website.ownerId,
            websiteId: website.id,
            currency,
            amountMinor: Number(session.amount_total) || 0,
            refundedMinor: refunded ? Number(session.amount_total) || 0 : Number(chargeOf(intent)?.amount_refunded) || 0,
            reversed: disputes.some((dispute) => dispute.status === "lost"),
          })
      : null;

    const sale = await createSaleOnce({
      disputes,
      after: commerce,
      data: {
        sellerId: website.ownerId,
        source: "WEBSITE",
        websiteId: website.id,
        buttonId: meta.button_id || null,
        itemName: meta.button_name || "Checkout",
        amount,
        currency,
        applicationFeeAmount: intent.application_fee_amount ?? 0,
        customerEmail,
        paymentIntentId,
        ...saleDiscountFields(meta, fromMinorUnits, currency),
        delivered: true,
        deliveredAt: new Date(),
        ...(refunded ? { refundedAt: new Date() } : {}),
        ...tipCreate(meta, website.ownerId),
      },
      select: { id: true, createdAt: true },
    });
    if (!sale) return;
    if (refunded) {
      console.info(`checkout ${session.id} was already refunded when it was recorded; payment.completed not sent`);
      return;
    }
    if (meta.tip === "1") await announceTip(prisma, sale.id);

    const invoice = idOf(session.invoice)
      ? await paymentDocuments(getStripe(), { invoiceId: idOf(session.invoice), stripeAccount: event.account })
      : null;
    await deliverWebhook(website.webhookUrl, website.webhookSecret, "payment.completed", {
      sale_id: sale.id,
      website_id: website.id,
      button_id: meta.button_id || null,
      product: meta.button_name || "Checkout",
      amount,
      currency,
      ...(meta.discount_code_id ? { discount_code: meta.discount_code || null } : {}),
      customer_email: customerEmail,
      payment_intent: paymentIntentId,
      receipt_url: stripeDocumentUrl(chargeOf(intent)?.receipt_url),
      invoice_url: invoice?.invoiceUrl ?? null,
      invoice_pdf: invoice?.invoicePdf ?? null,
      created_at: sale.createdAt.toISOString(),
    }, deliveryFor(website, sale.id, "payment.completed", sale.id));
    if (sale.slot) {
      const closed = Boolean(sale.slot.disputeClosedAt);
      await deliverWebhook(website.webhookUrl, website.webhookSecret, closed ? "payment.dispute_closed" : "payment.disputed", {
        sale_id: sale.id,
        website_id: website.id,
        product: meta.button_name || "Checkout",
        amount,
        currency,
        customer_email: customerEmail,
        payment_intent: paymentIntentId,
        dispute_id: sale.slot.disputeId,
        status: sale.slot.disputeStatus,
        reason: sale.slot.disputeReason,
        ...(closed ? { outcome: sale.slot.disputeOutcome } : {}),
      }, deliveryFor(website, sale.id, closed ? "payment.dispute_closed" : "payment.disputed", sale.slot.disputeId));
    }
    return;
  }

  if (meta.guild_id) {
    const target = await guildTarget({ session, meta, account: event.account, amount, currency });
    if (!target) return;
    const { guild, link, sellerId } = target;

    const intent = await getStripe().paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] }, {
      stripeAccount: event.account,
    });
    if (!fromPlatform(intent)) return;
    const refunded = fullyRefunded(intent);
    const disputes = refunded ? [] : await chargeDisputes(intent, event.account);

    const productRef = link ? link.productId : meta.product_id || null;
    const discordUserId = link ? link.discordUserId : meta.discord_user_id || null;

    let grantRoleId = null;
    let deliveryMessage = null;
    let productId = null;
    let useCodes = false;
    let roleDurationDays = null;
    let perUserLimit = null;
    if (productRef) {
      const product = await prisma.guildProduct.findFirst({
        where: { id: productRef, guildId: guild.id },
        select: {
          id: true,
          grantRoleId: true,
          deliveryMessage: true,
          useCodes: true,
          roleDurationDays: true,
          perUserLimit: true,
        },
      });
      productId = product?.id ?? null;
      grantRoleId = product?.grantRoleId ?? null;
      deliveryMessage = product?.deliveryMessage ?? null;
      useCodes = Boolean(product?.useCodes);
      roleDurationDays = grantRoleId ? product?.roleDurationDays ?? null : null;
      perUserLimit = product?.perUserLimit ?? null;
    }
    const delivered = !(discordUserId && (grantRoleId || deliveryMessage || useCodes));

    const created = await createGuildSale({
      disputes,
      perUserLimit: refunded ? null : perUserLimit,
      data: {
        sellerId,
        source: "GUILD",
        guildId: guild.id,
        productId,
        roleDurationDays,
        itemName: meta.product_name || "Product",
        amount,
        currency,
        applicationFeeAmount: intent.application_fee_amount ?? 0,
        customerEmail,
        paymentIntentId,
        discordUserId,
        grantRoleId,
        deliveryMessage,
        delivered,
        deliveryError: useCodes && !delivered && !refunded ? CODE_PENDING : null,
        payLinkId: link?.id ?? (meta.pay_link_id || null),
        ...(refunded ? { refundedAt: new Date() } : {}),
        ...tipCreate(meta, sellerId),
      },
    });
    if (!created) return;
    const { sale, overLimit, slot } = created;

    if (refunded) {
      console.info(`checkout ${session.id} was already refunded when it was recorded; nothing is delivered`);
      await notifyGuild(guild.id, "refund", {
        title: "Refund issued",
        description: `**${meta.product_name || "Product"}** was refunded before the sale was recorded, so it is not delivered.`,
        color: "info",
      });
      return;
    }

    if (useCodes && !overLimit) await attachCode(sale.id, codeRef(link, meta));

    await notifyGuild(guild.id, "paymentSuccess", {
      title: "New sale",
      description: `**${meta.product_name || "Product"}** sold for ${amount.toFixed(2)} ${currency}.`,
      color: "success",
    });
    if (meta.tip === "1") await announceTip(prisma, sale.id);

    if (slot?.disputeOutcome === "lost") {
      await notifyGuild(guild.id, "disputes", {
        title: "Dispute lost",
        description: `The buyer won a dispute over **${meta.product_name || "Product"}** before the sale was recorded, so it is not delivered.`,
        color: "failure",
      });
    } else if (slot && !slot.disputeClosedAt) {
      await notifyGuild(guild.id, "disputes", {
        title: "Payment disputed",
        description:
          `The buyer disputed **${meta.product_name || "Product"}** before the sale was recorded. ` +
          "It is held until the dispute closes. Respond to it in your Stripe dashboard.",
        color: "failure",
      });
    }

    if (overLimit) {
      await notifyGuild(guild.id, "paymentFailed", {
        title: "Order over the buyer limit",
        description: `**${meta.product_name || "Product"}** was paid for by a buyer who already reached its limit. It was not delivered. Refund it, or send it anyway from the dashboard.`,
        color: "failure",
      });
    }
  }
}

async function websiteTarget(meta, account) {
  const website = await prisma.website.findUnique({
    where: { id: meta.website_id },
    select: {
      id: true,
      ownerId: true,
      webhookUrl: true,
      webhookSecret: true,
      owner: { select: { stripeAccountId: true } },
    },
  });
  if (!account) return null;
  if (website) return website.owner?.stripeAccountId === account ? website : null;

  // Website deleted mid checkout: the payment still reached this seller, so record it without one.
  const seller = await prisma.user.findUnique({
    where: { stripeAccountId: account },
    select: { id: true },
  });
  if (!seller) return null;
  return { id: null, ownerId: seller.id, webhookUrl: null, webhookSecret: null, owner: { stripeAccountId: account } };
}

async function guildTarget({ session, meta, account, amount, currency }) {
  const guild = await prisma.guild.findUnique({
    where: { id: meta.guild_id },
    select: { id: true, ownerId: true, previousOwnerId: true, ownerChangedAt: true },
  });
  if (!guild) return null;

  const link = await prisma.payLink.findUnique({
    where: { sessionId: session.id },
    select: { id: true, guildId: true, sellerId: true, productId: true, discordUserId: true, codeId: true },
  });
  if (link && (link.guildId !== guild.id || (meta.pay_link_id && meta.pay_link_id !== link.id))) return null;
  if (!link && !(await linklessSaleValid({ guild, meta, account, amount, currency }))) {
    console.error(`checkout ${session.id} for guild ${guild.id} has no pay link and does not match the server's product, price or payee; not recorded`);
    return null;
  }

  const sellerId = await guildSeller({ guild, link, meta, session, account });
  return sellerId ? { guild, link, sellerId } : null;
}

async function awaitedSale(paymentIntentId, account) {
  const sessions = await getStripe().checkout.sessions.list(
    { payment_intent: paymentIntentId, limit: 1 },
    { stripeAccount: account }
  );
  const session = sessions?.data?.[0];
  if (!session?.id) return awaitedRoleSubscriptionPayment(paymentIntentId, account);
  if (session.mode !== "payment") return false;
  const meta = session.metadata ?? {};
  if (meta.website_id) return Boolean(await websiteTarget(meta, account));
  if (!meta.guild_id) return false;
  const currency = (session.currency ?? "pln").toUpperCase();
  const amount = fromMinorUnits(session.amount_total, currency);
  return Boolean(await guildTarget({ session, meta, account, amount, currency }));
}

async function linklessSaleValid({ guild, meta, account, amount, currency }) {
  if (!guild.ownerId || typeof meta.product_id !== "string" || !meta.product_id) return false;
  const owner = await prisma.user.findUnique({
    where: { id: guild.ownerId },
    select: { stripeAccountId: true, deletedAt: true, deletionRequestedAt: true },
  });
  if (!owner?.stripeAccountId || owner.stripeAccountId !== account || owner.deletedAt || owner.deletionRequestedAt) {
    return false;
  }
  const product = await prisma.guildProduct.findFirst({
    where: { id: meta.product_id, guildId: guild.id },
    select: { price: true, currency: true, active: true, tipSettings: true },
  });
  if (!product || product.active !== true) return false;
  if (String(product.currency).toUpperCase() !== currency) return false;
  const tip = meta.tip === "1" ? tipSettingsOf(product.tipSettings, currency) : null;
  if (tip) return !parseTipAmount(amount, tip, currency).error;
  return sameAmount(product.price, amount);
}

async function createGuildSale({ data, perUserLimit, disputes = [] }) {
  const lockKey = data.discordUserId ? `bot-checkout:${data.guildId}:${data.discordUserId}` : null;
  try {
    return await prisma.$transaction(async (tx) => {
      if (lockKey) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      const existing = await tx.sale.findUnique({ where: { paymentIntentId: data.paymentIntentId }, select: { id: true } });
      if (existing) return null;
      const overLimit =
        !data.delivered &&
        Boolean(data.productId) &&
        perUserLimit != null &&
        (await tx.sale.count({
          where: { productId: data.productId, discordUserId: data.discordUserId, refundedAt: null },
        })) >= perUserLimit;
      const sale = await tx.sale.create({
        data: { ...data, ...(overLimit ? { deliveryError: LIMIT_EXCEEDED } : {}) },
        select: { id: true },
      });
      const slot = disputes.length ? await seedDisputes(tx, sale.id, disputes) : null;
      return { sale, overLimit, slot };
    });
  } catch (error) {
    if (error.code === "P2002" && await prisma.sale.findUnique({
      where: { paymentIntentId: data.paymentIntentId },
      select: { id: true },
    })) return null;
    throw error;
  }
}

async function seedDisputes(tx, saleId, disputes) {
  for (const dispute of disputes) {
    const known = await tx.saleDispute.findUnique({ where: { id: dispute.id }, select: { id: true } });
    if (known) continue;
    const closed = CLOSED_DISPUTE.has(dispute.status);
    await tx.saleDispute.create({
      data: {
        id: dispute.id,
        saleId,
        status: shortText(dispute.status),
        reason: shortText(dispute.reason),
        openedAt: disputeTime(dispute),
        closedAt: closed ? new Date() : null,
        outcome: closed ? disputeOutcome(dispute.status) : null,
      },
    });
  }
  return syncDisputeSlot(tx, saleId);
}

async function guildSeller({ guild, link, meta, session, account }) {
  let candidates = [];
  if (link?.sellerId) {
    candidates = [link.sellerId];
  } else {
    if (guild.ownerId) candidates.push(guild.ownerId);
    const started = session.created ? new Date(session.created * 1000) : null;
    if (guild.previousOwnerId && guild.ownerChangedAt && started && started <= guild.ownerChangedAt) {
      candidates.push(guild.previousOwnerId);
    }
    if (meta.seller_id && candidates.includes(meta.seller_id)) {
      candidates = [meta.seller_id, ...candidates.filter((id) => id !== meta.seller_id)];
    }
  }

  for (const id of candidates) {
    const seller = await prisma.user.findUnique({ where: { id }, select: { id: true, stripeAccountId: true } });
    if (seller?.stripeAccountId && seller.stripeAccountId === account) return seller.id;
  }
  return null;
}

async function attachCode(saleId, ref) {
  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    select: {
      id: true,
      productId: true,
      guildId: true,
      deliveryCode: true,
      deliveryError: true,
      itemName: true,
      delivered: true,
      discordUserId: true,
      disputeOutcome: true,
      refundedAt: true,
    },
  });
  if (!sale?.productId || sale.deliveryCode || sale.deliveryError === LIMIT_EXCEEDED) return;
  if (sale.disputeOutcome === "lost" || sale.refundedAt) return;

  const product = await prisma.guildProduct.findUnique({
    where: { id: sale.productId },
    select: { useCodes: true },
  });
  if (!product?.useCodes) return;

  const code = await claimCodeForSale({
    saleId: sale.id,
    productId: sale.productId,
    reservedCodeId: ref.codeId || null,
    holder: ref.holder || null,
  });

  if (code) {
    const resend = sale.delivered && sale.discordUserId ? { delivered: false, deliveryAttempts: 0 } : {};
    await prisma.sale.update({
      where: { id: sale.id },
      data: { deliveryCode: code, deliveryError: null, ...resend },
    });
    return;
  }

  if (sale.delivered && !sale.discordUserId) return;
  const requeue = sale.delivered ? { delivered: false, deliveryAttempts: 0, nextAttemptAt: new Date() } : {};
  await prisma.sale.update({
    where: { id: sale.id },
    data: { deliveryError: OUT_OF_CODES, ...requeue },
  });
  if (sale.guildId) {
    await notifyGuild(sale.guildId, "paymentFailed", {
      title: "Out of codes",
      description: `**${sale.itemName}** was paid for, but its code pool is empty. Add codes in the dashboard and retry delivery.`,
      color: "failure",
    });
  }
}

async function createSaleOnce({ disputes = [], after = null, ...args }) {
  try {
    if (!disputes.length && !after) return await prisma.sale.create(args);
    return await prisma.$transaction(async (tx) => {
      const sale = await tx.sale.create(args);
      const slot = disputes.length ? await seedDisputes(tx, sale.id, disputes) : null;
      if (after) await after(tx, sale);
      return { ...sale, slot };
    });
  } catch (error) {
    if (error.code === "P2002" && await prisma.sale.findUnique({
      where: { paymentIntentId: args.data.paymentIntentId },
      select: { id: true },
    })) return null;
    throw error;
  }
}

async function handleSubscriptionStart(event) {
  if (event.account) return;
  const s = event.data.object;
  const userId = s.metadata?.userId || s.client_reference_id;
  if (!userId || !["pro", "network"].includes(s.metadata?.plan) || typeof s.subscription !== "string") return;
  const sub = await getStripe().subscriptions.retrieve(s.subscription);
  await syncSubscription(sub, userId);
}

async function handleSubscriptionChange(event) {
  if (event.account) return;
  const sub = event.type === "customer.subscription.deleted"
    ? event.data.object
    : await getStripe().subscriptions.retrieve(event.data.object.id);
  await syncSubscription(sub);
}

const ENDED_SUBSCRIPTION = new Set(["canceled", "incomplete_expired"]);

async function tombstoned(where, sub) {
  const closed = await prisma.user.findFirst({ where: { ...where, deletedAt: { not: null } }, select: { id: true } });
  if (!closed) return false;
  if (sub?.id && !ENDED_SUBSCRIPTION.has(sub.status)) {
    await getStripe().subscriptions.cancel(sub.id);
    console.warn(`subscription ${sub.id} of deleted account ${closed.id} was ${sub.status}; canceled it`);
  } else {
    console.warn(`subscription event for deleted account ${closed.id} ignored`);
  }
  return true;
}

async function refundLatestInvoice(sub) {
  const invoiceId = idOf(sub.latest_invoice);
  if (!invoiceId) return null;
  const stripe = getStripe();
  const payments = await stripe.invoicePayments.list({ invoice: invoiceId, status: "paid", limit: 10 });
  let refunded = null;
  for (const entry of payments?.data ?? []) {
    const intent = idOf(entry?.payment?.payment_intent);
    const charge = intent ? null : idOf(entry?.payment?.charge);
    if ((!intent && !charge) || entry.amount_paid === 0) continue;
    try {
      await stripe.refunds.create(
        { ...(intent ? { payment_intent: intent } : { charge }), reason: "duplicate", metadata: { quickpay: "duplicate_pro_subscription" } },
        { idempotencyKey: `duplicate-pro-refund:${intent || charge}` }
      );
    } catch (error) {
      if (error?.code !== "charge_already_refunded") throw error;
    }
    if (intent) await creditRefund(intent, null);
    refunded = invoiceId;
  }
  return refunded;
}

async function endDuplicate(sub, keptId) {
  const refunded = await refundLatestInvoice(sub);
  if (!ENDED_SUBSCRIPTION.has(sub.status)) {
    await getStripe().subscriptions.cancel(
      sub.id,
      { prorate: false, invoice_now: false },
      { idempotencyKey: `duplicate-pro-cancel:${sub.id}` }
    );
  }
  console.warn(
    `duplicate Pro subscription ${sub.id} canceled${refunded ? `, invoice ${refunded} refunded` : ", nothing to refund"}; ${keptId} stays active`
  );
}

async function syncSubscription(sub, checkoutUserId, attempt = 0) {
  const active = ACTIVE_SUBSCRIPTION.has(sub.status);
  const userId = checkoutUserId || sub.metadata?.userId;
  const where = userId ? { id: userId } : { stripeSubscriptionId: sub.id };
  if (await tombstoned(where, sub)) return;

  if (!active) {
    await prisma.user.updateMany({
      where: { ...where, stripeSubscriptionId: sub.id, deletedAt: null },
      data: { accountType: "BASIC", stripeSubscriptionStatus: shortText(sub.status) },
    });
    return;
  }

  const plan = planOfSubscription(sub);
  if (!plan) return;
  const user = await prisma.user.findFirst({
    where: { ...where, deletedAt: null },
    select: { id: true, stripeSubscriptionId: true },
  });
  if (!user) return;
  if (user.stripeSubscriptionId && user.stripeSubscriptionId !== sub.id) {
    const current = await getStripe().subscriptions.retrieve(user.stripeSubscriptionId);
    if (ACTIVE_SUBSCRIPTION.has(current.status)) {
      if (planOfSubscription(current) && subscriptionApp(sub) === "quickpay") await endDuplicate(sub, current.id);
      return;
    }
  }
  const written = await prisma.user.updateMany({
    where: { id: user.id, stripeSubscriptionId: user.stripeSubscriptionId, deletedAt: null },
    data: {
      accountType: plan,
      stripeSubscriptionId: sub.id,
      stripeSubscriptionStatus: shortText(sub.status),
      stripeCustomerId: typeof sub.customer === "string" ? sub.customer : undefined,
    },
  });
  if (!written.count) {
    if (attempt < 2) return syncSubscription(sub, checkoutUserId, attempt + 1);
    throw new Error(`subscription ${sub.id} kept racing another change; Stripe will retry`);
  }

  const latest = await getStripe().subscriptions.retrieve(sub.id);
  const latestPlan = ACTIVE_SUBSCRIPTION.has(latest.status) ? planOfSubscription(latest) : null;
  if (latestPlan !== plan) {
    await prisma.user.updateMany({
      where: { id: user.id, stripeSubscriptionId: sub.id, deletedAt: null },
      data: { accountType: latestPlan ?? "BASIC", stripeSubscriptionStatus: shortText(latest.status) },
    });
  }
  if (typeof sub.customer === "string" && subscriptionApp(sub) === "quickpay") {
    await ensureIssuerFooter(getStripe(), sub.customer).catch((error) =>
      console.error(`issuer footer for ${sub.customer} failed:`, error?.code ?? error?.message ?? error)
    );
  }
}

async function handleExpired(event) {
  const session = event.data.object;
  if (!session?.id) return;
  if (event.account && session.metadata?.website_id && session.metadata?.discount_code_id) {
    await releaseHold(prisma, session.id);
    return;
  }
  await markCheckout({ sessionId: session.id }, "EXPIRED");
}

async function handleFailed(event) {
  const meta = event.data.object?.metadata ?? {};
  if (event.account && meta.website_id && meta.discount_code_id && event.data.object?.id) {
    await releaseHold(prisma, event.data.object.id);
    return;
  }
  if (!event.account || !meta.guild_id) return;
  const guild = await prisma.guild.findFirst({
    where: { id: meta.guild_id, owner: { stripeAccountId: event.account } },
    select: { id: true },
  });
  if (!guild) return;

  const session = event.data.object;
  if (session?.id) await releaseCheckout({ sessionId: session.id });

  await notifyGuild(meta.guild_id, "paymentFailed", {
    title: "Payment failed",
    description: `A payment for **${meta.product_name || "a product"}** did not go through.`,
    color: "failure",
  });
}

async function creditRefund(paymentIntentId, stripeAccount) {
  if (!paymentIntentId) return;
  try {
    await creditRefunds(getStripe(), {
      paymentIntentId,
      stripeAccount,
      owns: stripeAccount ? null : (invoice) => invoiceApp(invoice) !== "quickshop",
      memo: stripeAccount ? null : issuerFooter(),
    });
  } catch (error) {
    console.error(`credit note for refunded payment ${paymentIntentId} failed:`, error?.code ?? error?.message ?? error);
  }
}

async function handleRefund(event) {
  const charge = event.data.object;
  if (!event.account) {
    await creditRefund(idOf(charge?.payment_intent), null);
    return;
  }
  const paymentIntentId = typeof charge?.payment_intent === "string" ? charge.payment_intent : null;
  if (!paymentIntentId) return;

  const sale = await prisma.sale.findUnique({
    where: { paymentIntentId },
    select: {
      id: true,
      guildId: true,
      websiteId: true,
      itemName: true,
      amount: true,
      currency: true,
      customerEmail: true,
      refundedAt: true,
      grantRoleId: true,
      delivered: true,
      discordUserId: true,
      roleDurationDays: true,
      roleExpiresAt: true,
      roleRemovedAt: true,
      disputeOutcome: true,
      seller: { select: { stripeAccountId: true } },
      website: { select: { id: true, ownerId: true, webhookUrl: true, webhookSecret: true } },
      referral: { select: { id: true } },
    },
  });
  if (!sale) {
    // A partial refund counts too: answered with a retry, it is applied once the sale is recorded.
    if (charge.refunded || Number(charge.amount_refunded) > 0) await reversalBeforeSale(event, paymentIntentId, "refunded");
    return;
  }
  if (sale.seller.stripeAccountId !== event.account) return;
  await noteRefundedAmount(sale, charge);
  if (sale.referral) await syncReferralRefund(prisma, sale.id, charge.amount_refunded);
  await creditRefund(paymentIntentId, event.account);
  if (!charge.refunded || sale.refundedAt) return;

  const claimed = await prisma.$transaction(async (tx) => {
    await lockRoleStack(tx, sale);
    const now = new Date();
    const marked = await tx.sale.updateMany({
      where: { id: sale.id, refundedAt: null },
      data: { refundedAt: now },
    });
    if (!marked.count) return false;
    if (sale.grantRoleId && !sale.roleRemovedAt && sale.disputeOutcome !== "lost") await endRole(tx, sale.id, now);
    return true;
  });
  if (!claimed) return;

  if (sale.guildId) {
    await notifyGuild(sale.guildId, "refund", {
      title: "Refund issued",
      description: `**${sale.itemName}** was refunded.`,
      color: "info",
    });
  }

  if (sale.website) {
    await deliverWebhook(sale.website.webhookUrl, sale.website.webhookSecret, "payment.refunded", {
      sale_id: sale.id,
      website_id: sale.website.id,
      product: sale.itemName,
      amount: Number(sale.amount),
      currency: sale.currency,
      customer_email: sale.customerEmail,
      payment_intent: paymentIntentId,
    }, deliveryFor(sale.website, sale.id, "payment.refunded", sale.id));
  }
}

// Partial refunds keep the sale but lower what it counts towards a fundraising goal.
async function noteRefundedAmount(sale, charge) {
  const minor = Number(charge?.amount_refunded);
  if (!Number.isFinite(minor) || minor <= 0) return;
  const refunded = fromMinorUnits(minor, sale.currency);
  await prisma.sale.updateMany({
    where: { id: sale.id, OR: [{ refundedAmount: null }, { refundedAmount: { lt: refunded } }] },
    data: { refundedAmount: refunded },
  });
}

async function reversalBeforeSale(event, paymentIntentId, what) {
  if (eventAge(event) > REVERSAL_RETRY_MS) {
    console.error(`${what} payment ${paymentIntentId} never got a recorded sale; giving up on ${event.id ?? event.type}`);
    return;
  }
  if (!platformApplicationId()) {
    throw new Error(`STRIPE_CONNECT_APPLICATION_ID is not set; cannot tell whether ${what} ${paymentIntentId} is a quickpay payment`);
  }
  const intent = await getStripe().paymentIntents.retrieve(paymentIntentId, {}, { stripeAccount: event.account });
  if (!fromPlatform(intent)) return;
  if (await awaitedSale(paymentIntentId, event.account)) {
    throw new Error(`no sale is recorded yet for ${what} payment ${paymentIntentId}`);
  }
}

async function endRole(tx, saleId, now) {
  const sale = await tx.sale.findUnique({
    where: { id: saleId },
    select: {
      id: true,
      guildId: true,
      discordUserId: true,
      grantRoleId: true,
      roleDurationDays: true,
      roleExpiresAt: true,
      roleRemovedAt: true,
    },
  });
  if (!sale?.grantRoleId || sale.roleRemovedAt) return;

  const end = sale.roleExpiresAt;
  const duration = (sale.roleDurationDays ?? 0) * DAY_MS;
  const shift =
    duration > 0 && end && end > now
      ? Math.min(end.getTime() - Math.max(now.getTime(), end.getTime() - duration), duration)
      : 0;

  const later = shift > 0
    ? await tx.sale.findMany({
        where: {
          id: { not: sale.id },
          guildId: sale.guildId,
          discordUserId: sale.discordUserId,
          grantRoleId: sale.grantRoleId,
          roleSubscriptionId: null,
          refundedAt: null,
          roleRemovedAt: null,
          roleExpiresAt: { gte: end },
        },
        select: { id: true, roleExpiresAt: true },
      })
    : [];

  await tx.sale.updateMany({ where: { id: sale.id, roleRemovedAt: null }, data: { roleExpiresAt: now } });
  for (const other of later) {
    await tx.sale.updateMany({
      where: { id: other.id },
      data: { roleExpiresAt: new Date(other.roleExpiresAt.getTime() - shift) },
    });
  }
}

const DISPUTE_SELECT = {
  id: true,
  disputeStatus: true,
  disputeReason: true,
  guildId: true,
  itemName: true,
  amount: true,
  currency: true,
  customerEmail: true,
  refundedAt: true,
  grantRoleId: true,
  delivered: true,
  deliveryCode: true,
  discordUserId: true,
  roleDurationDays: true,
  roleExpiresAt: true,
  roleRemovedAt: true,
  disputeId: true,
  disputedAt: true,
  disputeClosedAt: true,
  disputeOutcome: true,
  seller: { select: { stripeAccountId: true } },
  website: { select: { id: true, ownerId: true, webhookUrl: true, webhookSecret: true } },
  referral: { select: { id: true } },
};

const DISPUTE_CODE_KEPT = "Dispute lost: the code was already delivered and cannot be taken back.";

const disputeTime = (dispute) => (dispute.created ? new Date(dispute.created * 1000) : new Date());

const disputeOutcome = (status) => (status === "won" ? "won" : status === "lost" ? "lost" : "other");

async function disputePaymentIntent(dispute, account) {
  const direct = idOf(dispute.payment_intent);
  if (direct) return direct;
  if (dispute.charge && typeof dispute.charge === "object" && dispute.charge.payment_intent) {
    return idOf(dispute.charge.payment_intent);
  }
  const chargeId = idOf(dispute.charge);
  if (!chargeId) return null;
  const charge = await getStripe().charges.retrieve(chargeId, {}, { stripeAccount: account });
  return idOf(charge?.payment_intent);
}

async function disputedSale(event) {
  const dispute = event.data.object;
  if (!event.account || !dispute?.id) return null;

  const paymentIntentId = await disputePaymentIntent(dispute, event.account);
  if (!paymentIntentId) return null;

  const sale = await prisma.sale.findUnique({ where: { paymentIntentId }, select: DISPUTE_SELECT });
  if (!sale) {
    await reversalBeforeSale(event, paymentIntentId, "disputed");
    return null;
  }
  if (sale.seller?.stripeAccountId !== event.account) return null;
  return { sale, dispute, paymentIntentId };
}

// What the delivery history records with a website event. The key makes a replayed Stripe event a no-op.
const deliveryFor = (website, saleId, event, key) => ({
  websiteId: website.id,
  sellerId: website.ownerId,
  saleId,
  dedupeKey: `${event}:${key}`,
});

function disputePayload(sale, dispute, paymentIntentId) {
  return {
    sale_id: sale.id,
    website_id: sale.website.id,
    product: sale.itemName,
    amount: Number(sale.amount),
    currency: sale.currency,
    customer_email: sale.customerEmail,
    payment_intent: paymentIntentId,
    dispute_id: dispute.id,
    status: shortText(dispute.status),
    reason: shortText(dispute.reason),
  };
}

const DISPUTE_ROW = { id: true, saleId: true, status: true, reason: true, outcome: true, openedAt: true, closedAt: true };

async function syncDisputeSlot(tx, saleId) {
  const rows = await tx.saleDispute.findMany({
    where: { saleId },
    orderBy: [{ openedAt: "asc" }, { id: "asc" }],
    select: DISPUTE_ROW,
  });
  if (!rows.length) return null;
  const open = rows.filter((row) => !row.closedAt);
  const lost = rows.some((row) => row.outcome === "lost");
  const current = open.at(-1) ?? rows.at(-1);
  const slot = {
    disputeId: current.id,
    disputeStatus: current.status,
    disputeReason: current.reason,
    disputedAt: current.openedAt,
    disputeClosedAt: open.length ? null : current.closedAt,
    disputeOutcome: lost ? "lost" : open.length ? null : current.outcome,
  };
  // A dispute the seller won releases a held order: it is handed to the bot on its next poll.
  const released = !open.length && !lost && DISPUTE_RELEASED.includes(current.outcome);
  await tx.sale.update({ where: { id: saleId }, data: released ? { ...slot, nextAttemptAt: new Date() } : slot });
  return slot;
}

async function knownDispute(tx, sale, dispute) {
  const row = await tx.saleDispute.findUnique({ where: { id: dispute.id }, select: DISPUTE_ROW });
  if (row || !sale.disputeId || sale.disputeId !== dispute.id) return row;
  return tx.saleDispute.create({
    data: {
      id: sale.disputeId,
      saleId: sale.id,
      status: sale.disputeStatus ?? null,
      reason: sale.disputeReason ?? null,
      openedAt: sale.disputedAt ?? disputeTime(dispute),
      closedAt: sale.disputeClosedAt ?? null,
      outcome: sale.disputeClosedAt ? sale.disputeOutcome ?? null : null,
    },
    select: DISPUTE_ROW,
  });
}

async function handleDisputeOpen(event) {
  const found = await disputedSale(event);
  if (!found) return;
  const { sale, dispute, paymentIntentId } = found;

  const fields = { status: shortText(dispute.status), reason: shortText(dispute.reason) };
  const opened = await prisma.$transaction(async (tx) => {
    await lockRoleStack(tx, sale);
    await lockSale(tx, sale.id);
    const row = await knownDispute(tx, sale, dispute);
    if (row) {
      if (row.saleId !== sale.id || row.closedAt) return false;
      await tx.saleDispute.update({ where: { id: dispute.id }, data: fields });
      await syncDisputeSlot(tx, sale.id);
      return false;
    }
    await tx.saleDispute.create({
      data: { id: dispute.id, saleId: sale.id, ...fields, openedAt: disputeTime(dispute) },
    });
    await syncDisputeSlot(tx, sale.id);
    return true;
  });
  if (!opened) return;

  if (sale.guildId) {
    await notifyGuild(sale.guildId, "disputes", {
      title: "Payment disputed",
      description:
        `The buyer disputed **${sale.itemName}** (${Number(sale.amount).toFixed(2)} ${sale.currency}). ` +
        "Anything not yet delivered is held until the dispute closes. Respond to it in your Stripe dashboard.",
      color: "failure",
    });
  }

  if (sale.website) {
    await deliverWebhook(
      sale.website.webhookUrl,
      sale.website.webhookSecret,
      "payment.disputed",
      disputePayload(sale, dispute, paymentIntentId),
      deliveryFor(sale.website, sale.id, "payment.disputed", dispute.id)
    );
  }
}

async function handleDisputeClosed(event) {
  const found = await disputedSale(event);
  if (!found) return;
  const { sale, dispute, paymentIntentId } = found;

  const outcome = disputeOutcome(dispute.status);
  const result = await prisma.$transaction(async (tx) => {
    await lockRoleStack(tx, sale);
    await lockSale(tx, sale.id);
    const row = await knownDispute(tx, sale, dispute);
    if (row && (row.saleId !== sale.id || row.closedAt)) return null;

    const closedAt = new Date();
    const fields = { status: shortText(dispute.status), reason: shortText(dispute.reason), outcome, closedAt };
    if (row) {
      const claimed = await tx.saleDispute.updateMany({ where: { id: dispute.id, closedAt: null }, data: fields });
      if (!claimed.count) return null;
    } else {
      await tx.saleDispute.create({ data: { id: dispute.id, saleId: sale.id, openedAt: disputeTime(dispute), ...fields } });
    }

    const before = await tx.sale.findUnique({
      where: { id: sale.id },
      select: { refundedAt: true, delivered: true, deliveryCode: true, grantRoleId: true, roleRemovedAt: true, disputeOutcome: true },
    });
    const slot = await syncDisputeSlot(tx, sale.id);
    if (sale.referral) await syncReferralReversal(tx, sale.id, slot?.disputeOutcome === "lost");
    const codeKept = outcome === "lost" && before.delivered && Boolean(before.deliveryCode);
    if (codeKept) await tx.sale.update({ where: { id: sale.id }, data: { deliveryError: DISPUTE_CODE_KEPT } });
    const endsRole =
      slot?.disputeOutcome === "lost" &&
      before.disputeOutcome !== "lost" &&
      !before.refundedAt &&
      Boolean(before.grantRoleId) &&
      !before.roleRemovedAt;
    if (endsRole) await endRole(tx, sale.id, closedAt);
    return { endsRole, codeKept, stillHeld: Boolean(slot && !slot.disputeClosedAt), delivered: before.delivered, refundedAt: before.refundedAt };
  });
  if (!result) return;

  if (sale.guildId) {
    await notifyGuild(
      sale.guildId,
      "disputes",
      disputeClosedMessage({ ...sale, delivered: result.delivered, refundedAt: result.refundedAt }, outcome, result)
    );
  }

  if (sale.website) {
    await deliverWebhook(sale.website.webhookUrl, sale.website.webhookSecret, "payment.dispute_closed", {
      ...disputePayload(sale, dispute, paymentIntentId),
      outcome,
    }, deliveryFor(sale.website, sale.id, "payment.dispute_closed", dispute.id));
  }
}

function disputeClosedMessage(sale, outcome, { endsRole, codeKept, stillHeld }) {
  const released = sale.refundedAt
    ? "The order was refunded, so nothing more is delivered."
    : stillHeld
      ? "Another dispute on this payment is still open, so the order stays held."
      : "Anything held for it is delivered again.";
  if (outcome === "won") {
    return {
      title: "Dispute won",
      description: `The dispute over **${sale.itemName}** closed in your favour. ${released}`,
      color: "success",
    };
  }
  if (outcome === "lost") {
    const notes = [
      endsRole ? "The role from this order is being removed." : null,
      !sale.delivered ? "It will not be delivered." : null,
      codeKept ? "Its code was already delivered and cannot be taken back." : null,
    ].filter(Boolean);
    return {
      title: "Dispute lost",
      description: `The buyer won the dispute over **${sale.itemName}**, so the payment was reversed.${notes.length ? ` ${notes.join(" ")}` : ""}`,
      color: "failure",
    };
  }
  return {
    title: "Dispute closed",
    description: `The dispute over **${sale.itemName}** closed without a chargeback. ${released}`,
    color: "info",
  };
}
