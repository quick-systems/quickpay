import { prisma } from "@/lib/prisma";
import { constructWebhookEvent, getStripe, isStripeConfigured, isWebhookConfigured } from "@/lib/stripe";
import { notifyGuild } from "@/lib/notify";
import { deliverWebhook } from "@/lib/deliver-webhook";
import { markCheckout } from "@/lib/pay-link";
import { fromMinorUnits } from "@/lib/currencies";

export async function POST(request) {
  if (!isStripeConfigured()) return new Response("Payments are not configured", { status: 503 });
  if (!isWebhookConfigured()) return new Response("Webhook secret missing", { status: 503 });

  const signature = request.headers.get("stripe-signature");
  const payload = await request.text();

  let event;
  try {
    event = constructWebhookEvent(payload, signature);
  } catch (error) {
    // Never trust an unverified payload: anyone can POST here.
    console.error("webhook signature check failed:", error.message);
    return new Response("Invalid signature", { status: 400 });
  }

  try {
    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      const session = event.data.object;
      if (session.payment_status === "paid" || session.payment_status === "no_payment_required") {
        if (session.mode === "subscription") await handleSubscriptionStart(event);
        else if (session.mode === "payment") await recordSale(event);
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
    }
  } catch (error) {
    // A 500 makes Stripe retry, which is what we want for a transient failure.
    console.error(`handling ${event.type} failed:`, error);
    return new Response("Handler failed", { status: 500 });
  }

  return Response.json({ received: true });
}

async function recordSale(event) {
  const session = event.data.object;
  const meta = session.metadata ?? {};
  const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : null;
  // All shop payments are direct charges on a connected account.
  if (!event.account || !paymentIntentId) return;

  // Stripe retries webhooks, so the payment intent is the idempotency key.
  if (paymentIntentId) {
    const existing = await prisma.sale.findUnique({
      where: { paymentIntentId },
      select: { id: true },
    });
    if (existing) return;
  }

  const currency = (session.currency ?? "pln").toUpperCase();
  const amount = fromMinorUnits(session.amount_total, currency);
  const customerEmail = session.customer_details?.email ?? null;

  if (meta.website_id) {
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
    if (!website) return;
    if (event.account && website.owner?.stripeAccountId !== event.account) return;

    const intent = await getStripe().paymentIntents.retrieve(paymentIntentId, {
      stripeAccount: event.account,
    });

    const sale = await createSaleOnce({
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
        delivered: true,
        deliveredAt: new Date(),
      },
      select: { id: true, createdAt: true },
    });
    if (!sale) return;

    // Let the seller's backend react to the payment.
    await deliverWebhook(website.webhookUrl, website.webhookSecret, "payment.completed", {
      sale_id: sale.id,
      website_id: website.id,
      button_id: meta.button_id || null,
      product: meta.button_name || "Checkout",
      amount,
      currency,
      customer_email: customerEmail,
      payment_intent: paymentIntentId,
      created_at: sale.createdAt.toISOString(),
    });
    return;
  }

  if (meta.guild_id) {
    const guild = await prisma.guild.findUnique({
      where: { id: meta.guild_id },
      select: { id: true, ownerId: true, owner: { select: { stripeAccountId: true } } },
    });
    if (!guild?.ownerId) return;
    if (event.account && guild.owner?.stripeAccountId !== event.account) return;

    const intent = await getStripe().paymentIntents.retrieve(paymentIntentId, {
      stripeAccount: event.account,
    });

    let grantRoleId = null;
    let deliveryMessage = null;
    if (meta.product_id) {
      const product = await prisma.guildProduct.findFirst({
        where: { id: meta.product_id, guildId: guild.id },
        select: { grantRoleId: true, deliveryMessage: true },
      });
      grantRoleId = product?.grantRoleId ?? null;
      deliveryMessage = product?.deliveryMessage ?? null;
    }
    const discordUserId = meta.discord_user_id || null;
    // Nothing to hand out (or no buyer id to hand it to) = already delivered.
    const delivered = !(discordUserId && (grantRoleId || deliveryMessage));

    const sale = await createSaleOnce({
      data: {
        sellerId: guild.ownerId,
        source: "GUILD",
        guildId: guild.id,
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
      },
    });
    if (!sale) return;

    // Tell the seller's Discord channel, if they opted in.
    await notifyGuild(guild.id, "paymentSuccess", {
      title: "New sale",
      description: `**${meta.product_name || "Product"}** sold for ${amount.toFixed(2)} ${currency}.`,
      color: "success",
    });
  }
}

async function createSaleOnce(args) {
  try {
    return await prisma.sale.create(args);
  } catch (error) {
    // Concurrent deliveries can both pass the initial existence check.
    if (error.code === "P2002" && await prisma.sale.findUnique({
      where: { paymentIntentId: args.data.paymentIntentId },
      select: { id: true },
    })) return null;
    throw error;
  }
}

/** Pro subscription checkout completed - flip the user to Pro. */
async function handleSubscriptionStart(event) {
  if (event.account) return;
  const s = event.data.object;
  const userId = s.metadata?.userId || s.client_reference_id;
  if (!userId || s.metadata?.plan !== "pro" || typeof s.subscription !== "string") return;
  const sub = await getStripe().subscriptions.retrieve(s.subscription);
  await syncSubscription(sub, userId);
}

/** Subscription changed or was cancelled - keep the plan in sync. */
async function handleSubscriptionChange(event) {
  if (event.account) return;
  // Retrieve current state: Stripe can deliver older events after newer ones.
  const sub = event.type === "customer.subscription.deleted"
    ? event.data.object
    : await getStripe().subscriptions.retrieve(event.data.object.id);
  await syncSubscription(sub);
}

async function syncSubscription(sub, checkoutUserId) {
  const active = sub.status === "active" || sub.status === "trialing";
  const userId = checkoutUserId || sub.metadata?.userId;
  const where = userId ? { id: userId } : { stripeSubscriptionId: sub.id };

  if (!active) {
    // An old canceled subscription must not revoke a newer Pro subscription.
    await prisma.user.updateMany({
      where: { ...where, stripeSubscriptionId: sub.id },
      data: { accountType: "BASIC" },
    });
  } else {
    const user = await prisma.user.findFirst({
      where,
      select: { id: true, stripeSubscriptionId: true },
    });
    if (!user) return;
    if (user.stripeSubscriptionId && user.stripeSubscriptionId !== sub.id) {
      const current = await getStripe().subscriptions.retrieve(user.stripeSubscriptionId);
      // Allow a new checkout after cancellation, while protecting a newer active plan.
      if (current.status === "active" || current.status === "trialing") return;
    }
    await prisma.user.updateMany({
      where: { id: user.id, stripeSubscriptionId: user.stripeSubscriptionId },
      data: {
        accountType: "PRO",
        stripeSubscriptionId: sub.id,
        stripeCustomerId: typeof sub.customer === "string" ? sub.customer : undefined,
      },
    });
  }
}

async function handleExpired(event) {
  const session = event.data.object;
  if (!session?.id) return;
  await markCheckout({ sessionId: session.id }, "EXPIRED");
}

/** A delayed payment (e.g. bank debit) failed after checkout. */
async function handleFailed(event) {
  const meta = event.data.object?.metadata ?? {};
  if (!event.account || !meta.guild_id) return;
  const guild = await prisma.guild.findFirst({
    where: { id: meta.guild_id, owner: { stripeAccountId: event.account } },
    select: { id: true },
  });
  if (!guild) return;

  await notifyGuild(meta.guild_id, "paymentFailed", {
    title: "Payment failed",
    description: `A payment for **${meta.product_name || "a product"}** did not go through.`,
    color: "failure",
  });
}

/** A charge was refunded: mark the sale and notify, if opted in. */
async function handleRefund(event) {
  const charge = event.data.object;
  // Partial refunds do not revoke delivery of the entire purchase.
  if (!event.account || !charge.refunded) return;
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
      seller: { select: { stripeAccountId: true } },
      website: { select: { id: true, webhookUrl: true, webhookSecret: true } },
    },
  });
  if (!sale || sale.seller.stripeAccountId !== event.account) return;

  // Only act the first time, so a Stripe retry does not re-notify or re-deliver.
  const firstRefund = !sale.refundedAt;
  if (!firstRefund) return;

  const claimed = await prisma.sale.updateMany({
    where: { id: sale.id, refundedAt: null },
    data: { refundedAt: new Date() },
  });
  if (!claimed.count) return;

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
    });
  }
}
