import { prisma } from "@/lib/prisma";
import { constructWebhookEvent, isStripeConfigured, isWebhookConfigured } from "@/lib/stripe";
import { notifyGuild } from "@/lib/notify";
import { deliverWebhook } from "@/lib/deliver-webhook";
import { markCheckout } from "@/lib/pay-link";
import { fromMinorUnits } from "@/lib/currencies";

/**
 * Stripe webhook. This is what records a sale, not the browser returning from
 * checkout, so a payment still lands if the buyer closes the tab.
 *
 * Connect delivers events for every connected account to this same route, and
 * `event.account` says which seller a payment belongs to. Stripe signs those
 * with the connected-accounts endpoint secret and platform events (the Pro
 * subscription lifecycle) with the platform one, so verification tries both -
 * see constructWebhookEvent.
 */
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
    if (event.type === "checkout.session.completed") {
      // A subscription checkout is the Pro upgrade; anything else is a sale.
      if (event.data.object?.mode === "subscription") await handleSubscriptionStart(event);
      else await recordSale(event);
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

  // Stripe retries webhooks, so the payment intent is the idempotency key.
  if (paymentIntentId) {
    const existing = await prisma.sale.findUnique({
      where: { paymentIntentId },
      select: { id: true },
    });
    if (existing) return;
  }

  const currency = (session.currency ?? "pln").toUpperCase();
  // Stripe reports minor units, and for zero-decimal currencies that unit is
  // the whole one - dividing by 100 unconditionally would record a 100x-too-low
  // yen sale.
  const amount = fromMinorUnits(session.amount_total, currency);
  const customerEmail = session.customer_details?.email ?? null;
  const fee = session.application_fee_amount ?? null;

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
    // Metadata is attacker-controlled: any connected account can create a
    // session on its own account carrying someone else's website_id. Only the
    // account that owns the website may book a sale against it.
    if (event.account && website.owner?.stripeAccountId !== event.account) return;

    const sale = await prisma.sale.create({
      data: {
        sellerId: website.ownerId,
        source: "WEBSITE",
        websiteId: website.id,
        buttonId: meta.button_id || null,
        itemName: meta.button_name || "Checkout",
        amount,
        currency,
        applicationFeeAmount: fee,
        customerEmail,
        paymentIntentId,
        // `delivered` tracks the Discord bot's hand-out queue, and nothing in
        // that queue is ever a website sale: the bot only polls guild sales
        // that have a buyer id and something to grant. Leaving this false left
        // every website sale sitting in the pending count forever, looking like
        // a stuck delivery. The webhook below is how a website sale is handed
        // over, so it is complete the moment the row exists.
        delivered: true,
        deliveredAt: new Date(),
      },
      select: { id: true, createdAt: true },
    });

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
    // Same guard as websites: the event has to come from the guild owner's
    // own connected account.
    if (event.account && guild.owner?.stripeAccountId !== event.account) return;

    // Snapshot what to deliver so the bot can hand it out even if the product is
    // later edited or deleted.
    let grantRoleId = null;
    let deliveryMessage = null;
    if (meta.product_id) {
      const product = await prisma.guildProduct.findUnique({
        where: { id: meta.product_id },
        select: { grantRoleId: true, deliveryMessage: true },
      });
      grantRoleId = product?.grantRoleId ?? null;
      deliveryMessage = product?.deliveryMessage ?? null;
    }
    const discordUserId = meta.discord_user_id || null;
    // Nothing to hand out (or no buyer id to hand it to) = already delivered.
    const delivered = !(discordUserId && (grantRoleId || deliveryMessage));

    await prisma.sale.create({
      data: {
        sellerId: guild.ownerId,
        source: "GUILD",
        guildId: guild.id,
        itemName: meta.product_name || "Product",
        amount,
        currency,
        applicationFeeAmount: fee,
        customerEmail,
        paymentIntentId,
        discordUserId,
        grantRoleId,
        deliveryMessage,
        delivered,
      },
    });

    // Tell the seller's Discord channel, if they opted in.
    notifyGuild(guild.id, "paymentSuccess", {
      title: "New sale",
      description: `**${meta.product_name || "Product"}** sold for ${amount.toFixed(2)} ${currency}.`,
      color: "success",
    });
  }
}

/** Pro subscription checkout completed - flip the user to Pro. */
async function handleSubscriptionStart(event) {
  const s = event.data.object;
  const userId = s.metadata?.userId || s.client_reference_id;
  if (!userId) return;

  await prisma.user.update({
    where: { id: userId },
    data: {
      accountType: "PRO",
      stripeCustomerId: typeof s.customer === "string" ? s.customer : undefined,
      stripeSubscriptionId: typeof s.subscription === "string" ? s.subscription : undefined,
    },
  });
}

/** Subscription changed or was cancelled - keep the plan in sync. */
async function handleSubscriptionChange(event) {
  const sub = event.data.object;
  const active = sub.status === "active" || sub.status === "trialing";
  // Match by the userId we stamped on the subscription, falling back to its id.
  const where = sub.metadata?.userId ? { id: sub.metadata.userId } : { stripeSubscriptionId: sub.id };

  if (event.type === "customer.subscription.deleted" || !active) {
    await prisma.user.updateMany({ where, data: { accountType: "BASIC", stripeSubscriptionId: null } });
  } else {
    await prisma.user.updateMany({
      where,
      data: {
        accountType: "PRO",
        stripeSubscriptionId: sub.id,
        stripeCustomerId: typeof sub.customer === "string" ? sub.customer : undefined,
      },
    });
  }
}

/**
 * A checkout timed out before it was paid. Nothing is recorded as a sale, so
 * the pay link is where it lands, and the bot reads it from there to tell the
 * buyer their link is dead rather than leaving "Almost there" on screen.
 */
async function handleExpired(event) {
  const session = event.data.object;
  if (!session?.id) return;
  await markCheckout({ sessionId: session.id }, "EXPIRED");
}

/** A delayed payment (e.g. bank debit) failed after checkout. */
async function handleFailed(event) {
  const meta = event.data.object?.metadata ?? {};
  if (!meta.guild_id) return;

  notifyGuild(meta.guild_id, "paymentFailed", {
    title: "Payment failed",
    description: `A payment for **${meta.product_name || "a product"}** did not go through.`,
    color: "failure",
  });
}

/** A charge was refunded: mark the sale and notify, if opted in. */
async function handleRefund(event) {
  const charge = event.data.object;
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
      website: { select: { id: true, webhookUrl: true, webhookSecret: true } },
    },
  });
  if (!sale) return;

  // Only act the first time, so a Stripe retry does not re-notify or re-deliver.
  const firstRefund = !sale.refundedAt;
  if (!firstRefund) return;

  await prisma.sale.update({ where: { id: sale.id }, data: { refundedAt: new Date() } });

  if (sale.guildId) {
    notifyGuild(sale.guildId, "refund", {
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
