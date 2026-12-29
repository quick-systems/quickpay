import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured, getBaseUrl } from "@/lib/stripe";
import { LIVE_SUBSCRIPTION, cancelPlanUrl, portalConfigId } from "@/lib/plan-billing";
import { returnUrlFor } from "@/lib/origin";

/** Opens Stripe's own cancel page for the plan subscription. Nothing ends until the seller confirms there. */
export async function POST(request) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { accountType: true, stripeCustomerId: true, stripeSubscriptionId: true, deletedAt: true },
  });
  if (!user || user.deletedAt) return fail("Not signed in", 401);
  // The stored plan is Free while a failed payment is retried; that subscription can still be canceled.
  if (!user.stripeSubscriptionId || !user.stripeCustomerId) return fail("There is no subscription to cancel", 409);

  const body = await request.json().catch(() => null);
  const returnUrl = returnUrlFor(body?.return_to, getBaseUrl(), "/dash/account");
  const done = new URL(returnUrl);
  done.searchParams.set("canceled", "1");

  try {
    const stripe = getStripe();
    const subscription = await stripe.subscriptions.retrieve(user.stripeSubscriptionId);
    if (!LIVE_SUBSCRIPTION.has(subscription?.status)) return fail("This subscription has already ended", 409);
    if (subscription.cancel_at_period_end || subscription.cancel_at) return fail("This subscription is already set to end", 409);
    const url = await cancelPlanUrl(stripe, {
      customer: user.stripeCustomerId,
      subscription,
      returnUrl,
      doneUrl: done.toString(),
      configuration: await portalConfigId(stripe),
    });
    return ok({ url });
  } catch (error) {
    console.error("plan cancel failed:", error);
    return fail("Could not open the cancellation on Stripe", 502);
  }
}
