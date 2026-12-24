import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { buyerLocale } from "@/lib/buyer-locale";
import { getBaseUrl, isStripeConfigured } from "@/lib/stripe";
import { portalSessionUrl } from "@/lib/website-subscription-portal";
import { SUBSCRIBER_PERMISSION } from "@/lib/website-subscription-manage";

export const dynamic = "force-dynamic";

// Opens the customer portal of one subscriber, for the seller (to change the card or cancel with the buyer on the
// phone). The portal acts for the buyer, so it needs the same permission as cancelling or refunding.
export async function POST(request, { params }) {
  const workspace = await apiWorkspace(SUBSCRIBER_PERMISSION);
  if (workspace.response) return workspace.response;
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  const { id } = await params;
  const row = await prisma.websiteSubscription.findFirst({
    where: { id, sellerId: workspace.sellerId },
    select: { id: true, websiteId: true, stripeAccountId: true, stripeCustomerId: true, button: { select: { locale: true } } },
  });
  if (!row) return fail("Unknown subscription", 404);
  const seller = await prisma.user.findUnique({ where: { id: workspace.sellerId }, select: { stripeAccountId: true } });
  if (!seller?.stripeAccountId || seller.stripeAccountId !== row.stripeAccountId) {
    return fail("This subscription pays a Stripe account that is no longer connected to you", 409);
  }
  if (!row.stripeCustomerId) return fail("Stripe has no customer for this subscription yet", 409);

  try {
    const website = await prisma.website.findUnique({ where: { id: row.websiteId }, select: { locale: true } });
    const locale = buyerLocale({ locale: row.button?.locale, website });
    const url = await portalSessionUrl(row, { locale, returnUrl: `${getBaseUrl()}/dash/websites/${row.websiteId}/subscribers` });
    return ok({ url });
  } catch (error) {
    console.error(`portal for website subscription ${row.id} failed:`, error?.code ?? error?.message ?? error);
    return fail("Stripe could not open the customer portal. Try again in a moment.", 502);
  }
}
