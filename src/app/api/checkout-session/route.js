import { prisma } from "@/lib/prisma";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { feePercentForUser, applicationFee } from "@/lib/fees";
import { rateLimit, clientIp, tooManyRequests } from "@/lib/rate-limit";
import { normaliseOrigin } from "@/lib/origin";
import { toMinorUnits, fromMinorUnits, MIN_CHARGE_MINOR } from "@/lib/currencies";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (body, status = 200) => Response.json(body, { status, headers: CORS });

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/**
 * Creates an embedded Checkout session for a button.
 *
 * POST /api/checkout-session  { "website_id": "...", "button_id": "...", "return_url": "..." }
 *
 * The session is created on the seller's connected account, so Stripe's fee
 * comes out of their balance and quickpay takes application_fee_amount.
 *
 * The legacy PHP encrypted the client secret and had a second endpoint to
 * decrypt it, because the seller's Stripe secret key lived in our database.
 * Under Connect there is no such key, and a client secret is meant to be used
 * in the browser, so it is returned directly.
 */
export async function POST(request) {
  // Every call here creates a Stripe object, so it is the expensive one.
  const limit = await rateLimit(`session:${clientIp(request)}`, { limit: 10, windowMs: 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter, CORS);

  if (!isStripeConfigured()) return json({ error: true, message: "Payments are not configured" }, 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: true, message: "Body must be JSON" }, 400);
  }

  const { website_id: websiteId, button_id: buttonId, return_url: returnUrl } = body ?? {};
  if (!websiteId || !buttonId) {
    return json({ error: true, message: "website_id and button_id are required" }, 400);
  }

  const button = await prisma.checkoutButton.findFirst({
    where: { id: buttonId, websiteId },
    select: {
      id: true,
      name: true,
      price: true,
      currency: true,
      redirectUrl: true,
      website: {
        select: {
          domain: true,
          redirectUrl: true,
          owner: { select: { stripeAccountId: true, accountType: true, feePercentOverride: true } },
        },
      },
    },
  });

  if (!button) return json({ error: true, message: "Unknown button" }, 404);

  const sellerAccount = button.website.owner.stripeAccountId;
  if (!sellerAccount) {
    return json({ error: true, message: "This website cannot take payments yet" }, 409);
  }

  const amount = toMinorUnits(button.price, button.currency);
  if (amount < MIN_CHARGE_MINOR) {
    const floor = fromMinorUnits(MIN_CHARGE_MINOR, button.currency);
    return json({ error: true, message: `Minimum order value is ${floor} ${button.currency}` }, 422);
  }

  // Only ever return to the seller's own site. domain is stored as a full origin
  // (protocol + host + port); match the return_url's origin against it exactly.
  const siteOrigin = normaliseOrigin(button.website.domain);
  const fallback = button.redirectUrl || button.website.redirectUrl || siteOrigin;
  let destination = fallback;
  if (returnUrl) {
    try {
      const candidate = new URL(returnUrl);
      if (candidate.origin === siteOrigin) destination = candidate.toString();
    } catch {
      // Malformed return_url: keep the configured fallback.
    }
  }

  try {
    const session = await getStripe().checkout.sessions.create(
      {
        ui_mode: "embedded_page",
        mode: "payment",
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: button.currency.toLowerCase(),
              unit_amount: amount,
              product_data: { name: button.name },
            },
          },
        ],
        payment_intent_data: {
          application_fee_amount: applicationFee(amount, feePercentForUser(button.website.owner)),
        },
        metadata: { website_id: websiteId, button_id: button.id, button_name: button.name },
        return_url: `${destination}${destination.includes("?") ? "&" : "?"}quickpay=paid`,
      },
      { stripeAccount: sellerAccount }
    );

    return json({
      error: false,
      client_secret: session.client_secret,
      // Embedded Checkout on a connected account needs both of these.
      publishable_key: process.env.STRIPE_PUBLISHABLE_KEY ?? null,
      stripe_account: sellerAccount,
    });
  } catch (error) {
    console.error("checkout session failed:", error);
    return json({ error: true, message: "Could not start checkout" }, 502);
  }
}
