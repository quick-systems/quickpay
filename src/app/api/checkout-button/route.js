import { prisma } from "@/lib/prisma";
import { rateLimit, clientIp, tooManyRequests } from "@/lib/rate-limit";

const CORS = {
  // Buttons are embedded on customers' own domains, so this endpoint is public
  // by design. It only ever returns a name and a price.
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (body, status = 200) =>
  Response.json(body, { status, headers: CORS });

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/**
 * Describes one checkout button so the embed script can render it.
 * GET /api/checkout-button?website_id=...&button_id=...
 */
export async function GET(request) {
  // Unauthenticated by design: this runs on customers' own sites.
  const limit = await rateLimit(`button:${clientIp(request)}`, { limit: 60, windowMs: 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter, CORS);

  const params = request.nextUrl.searchParams;
  const websiteId = params.get("website_id");
  const buttonId = params.get("button_id");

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
      website: {
        select: { owner: { select: { stripeAccountId: true } } },
      },
    },
  });

  if (!button) return json({ error: true, message: "Unknown button" }, 404);

  // Selling only needs a connected Stripe account now.
  const sellable = Boolean(button.website.owner.stripeAccountId);

  return json({
    error: false,
    button: {
      id: button.id,
      name: button.name,
      price: Number(button.price),
      currency: button.currency,
      sellable,
    },
  });
}
