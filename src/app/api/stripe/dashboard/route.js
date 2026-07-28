import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

const STRIPE_DASHBOARD_URL = "https://dashboard.stripe.com/";

/**
 * Sends the seller to their Stripe dashboard.
 *
 * Sellers own their accounts and use the full dashboard, so they sign in at
 * stripe.com directly. Login links only exist for Express and Custom accounts.
 */
export async function POST() {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { stripeAccountId: true },
  });

  if (!user?.stripeAccountId) return fail("No Stripe account connected", 404);

  try {
    const account = await getStripe().accounts.retrieve(user.stripeAccountId);
    if (account.controller?.stripe_dashboard?.type === "full") {
      return ok({ url: STRIPE_DASHBOARD_URL });
    }

    const link = await getStripe().accounts.createLoginLink(user.stripeAccountId);
    return ok({ url: link.url });
  } catch (error) {
    console.error("stripe dashboard link failed:", error);
    return ok({ url: STRIPE_DASHBOARD_URL });
  }
}
