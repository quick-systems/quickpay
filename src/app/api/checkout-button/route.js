import { prisma } from "@/lib/prisma";
import { rateLimit, clientIp, tooManyRequests } from "@/lib/rate-limit";
import { publicCheckoutTheme } from "@/lib/checkout-theme";
import { normaliseLocale } from "@/lib/locales";
import { popupLabels } from "@/lib/pay-i18n";
import { chargesEnabled } from "@/lib/guilds";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (body, status = 200) =>
  Response.json(body, { status, headers: CORS });

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function GET(request) {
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
        select: { checkoutTheme: true, locale: true, owner: { select: { stripeAccountId: true, deletedAt: true } } },
      },
    },
  });

  if (!button) return json({ error: true, message: "Unknown button" }, 404);

  const owner = button.website.owner;
  const sellable = Boolean(owner.stripeAccountId) && !owner.deletedAt && (await chargesEnabled(owner.stripeAccountId));

  return json({
    error: false,
    button: {
      id: button.id,
      name: button.name,
      price: Number(button.price),
      currency: button.currency,
      sellable,
    },
    theme: publicCheckoutTheme(button.website.checkoutTheme),
    locale: normaliseLocale(button.website.locale),
    labels: popupLabels(button.website.locale),
  });
}
