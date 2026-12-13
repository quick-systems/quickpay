import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured, platformApplicationId } from "@/lib/stripe";
import { accountPaymentMethods } from "@/lib/payment-methods";

export const dynamic = "force-dynamic";

const STRIPE_PAYMENT_METHODS_URL = "https://dashboard.stripe.com/settings/payment_methods";

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return ok({ connected: false });

  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { stripeAccountId: true } });
  if (!user?.stripeAccountId) return ok({ connected: false });

  const stripe = getStripe();
  try {
    const [methods, account] = await Promise.all([
      accountPaymentMethods(stripe, user.stripeAccountId, platformApplicationId()),
      stripe.accounts.retrieve(user.stripeAccountId),
    ]);
    const ownDashboard = account?.controller?.stripe_dashboard?.type === "full" || account?.type === "standard";
    return ok({
      connected: true,
      chargesEnabled: Boolean(account?.charges_enabled),
      methods: methods.on,
      waiting: methods.waiting,
      manageUrl: ownDashboard ? STRIPE_PAYMENT_METHODS_URL : null,
    });
  } catch (error) {
    console.error("payment methods could not be read:", error?.code ?? error?.message ?? error);
    return fail("Stripe did not answer just now", 502);
  }
}
