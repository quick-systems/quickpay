import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";
import { getStripe, isStripeConfigured, getBaseUrl } from "@/lib/stripe";
import { feePercentForUser, applicationFee } from "@/lib/fees";
import { notifyGuild } from "@/lib/notify";
import { createPayLink, newPayLinkId } from "@/lib/pay-link";
import { toMinorUnits, fromMinorUnits, MIN_CHARGE_MINOR } from "@/lib/currencies";

export const dynamic = "force-dynamic";

/**
 * Creates a hosted Stripe Checkout link for a guild product, on the seller's
 * connected account. Body: { guild_id, product_id, buyer }.
 */
export async function POST(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }
  if (!isStripeConfigured()) {
    return Response.json({ error: true, message: "Payments are not configured" }, { status: 503 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: true, message: "Body must be JSON" }, { status: 400 });
  }

  const { guild_id: guildId, product_id: productId, buyer, discord_user_id: discordUserId } = body ?? {};
  const codeInput = typeof body?.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!guildId || !productId) {
    return Response.json({ error: true, message: "guild_id and product_id required" }, { status: 400 });
  }

  const product = await prisma.guildProduct.findFirst({
    where: { id: productId, guildId },
    select: {
      id: true,
      name: true,
      price: true,
      currency: true,
      guild: {
        select: {
          id: true,
          name: true,
          owner: { select: { stripeAccountId: true, accountType: true, feePercentOverride: true } },
        },
      },
    },
  });

  if (!product) return Response.json({ error: true, message: "Unknown product" }, { status: 404 });

  const seller = product.guild.owner?.stripeAccountId;
  if (!seller) {
    return Response.json({ error: true, message: "This server cannot take payments yet" }, { status: 409 });
  }

  const fullAmount = toMinorUnits(product.price, product.currency);
  if (fullAmount < MIN_CHARGE_MINOR) {
    const floor = fromMinorUnits(MIN_CHARGE_MINOR, product.currency);
    return Response.json(
      { error: true, message: `Minimum order value is ${floor} ${product.currency}` },
      { status: 422 }
    );
  }

  // Apply a discount code if one was given and is still valid.
  let discount = null;
  let amount = fullAmount;
  if (codeInput) {
    discount = await prisma.discountCode.findFirst({
      where: { guildId, code: codeInput, active: true },
      select: { id: true, percentOff: true, maxUses: true, usedCount: true },
    });
    if (!discount) {
      return Response.json({ error: true, message: "That code is not valid." }, { status: 422 });
    }
    // Reserve the redemption with a conditional update instead of checking
    // usedCount here and incrementing after the session exists: two buyers
    // spending the last use at the same moment would both read the same count
    // and both pass. Letting the database decide means one of them loses.
    const reserved = await prisma.discountCode.updateMany({
      where: {
        id: discount.id,
        active: true,
        ...(discount.maxUses != null ? { usedCount: { lt: discount.maxUses } } : {}),
      },
      data: { usedCount: { increment: 1 } },
    });
    if (reserved.count === 0) {
      return Response.json({ error: true, message: "That code has been used up." }, { status: 422 });
    }

    amount = Math.round(fullAmount * (1 - discount.percentOff / 100));
    // Stripe's floor still applies after the discount.
    if (amount < MIN_CHARGE_MINOR) amount = MIN_CHARGE_MINOR;
  }

  const base = getBaseUrl();
  // Generated before the session, because cancel_url has to point back at this
  // link: backing out of Stripe raises no event, so that redirect is the only
  // way to learn the buyer gave up.
  const payLinkId = newPayLinkId();

  try {
    const session = await getStripe().checkout.sessions.create(
      {
        mode: "payment",
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: product.currency.toLowerCase(),
              unit_amount: amount,
              product_data: { name: product.name },
            },
          },
        ],
        payment_intent_data: {
          application_fee_amount: applicationFee(amount, feePercentForUser(product.guild.owner)),
        },
        metadata: {
          guild_id: product.guild.id,
          product_id: product.id,
          product_name: product.name,
          // The buyer's Discord id, so the bot can deliver the role + message.
          discord_user_id: typeof discordUserId === "string" ? discordUserId : "",
        },
        success_url: `${base}/paid`,
        cancel_url: `${base}/pay/${payLinkId}/canceled`,
      },
      { stripeAccount: seller }
    );

    // Fire-and-forget: a notification must not delay the buyer's link.
    notifyGuild(product.guild.id, "checkoutStarted", {
      title: "Checkout started",
      description:
        `${buyer || "Someone"} started checkout for **${product.name}**` +
        (discount ? ` with code **${codeInput}** (-${discount.percentOff}%)` : "") +
        ".",
      color: "info",
    });

    // Handed out behind a short link: Stripe's own URL can be longer than the
    // 512 characters Discord allows on a link button. The row also carries the
    // checkout's state, so the bot can correct the buyer's message if this
    // never turns into a sale.
    const url = await createPayLink({
      id: payLinkId,
      url: session.url,
      sessionId: session.id,
      guildId: product.guild.id,
      discordUserId: typeof discordUserId === "string" ? discordUserId : null,
      productName: product.name,
      expiresAt: session.expires_at,
    });

    return Response.json({ error: false, url });
  } catch (error) {
    // Stripe never got the request, so hand the reserved redemption back —
    // otherwise every failure here quietly eats one use of the code.
    if (discount) {
      await prisma.discountCode
        .update({ where: { id: discount.id }, data: { usedCount: { decrement: 1 } } })
        .catch(() => {});
    }
    console.error("bot checkout failed:", error);
    return Response.json({ error: true, message: "Could not start checkout" }, { status: 502 });
  }
}
