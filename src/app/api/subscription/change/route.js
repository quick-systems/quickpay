import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured, getBaseUrl } from "@/lib/stripe";
import { ACTIVE_SUBSCRIPTION, planChangeUrl, planOfSubscription, portalConfigId } from "@/lib/plan-billing";
import { PLAN_FIELDS, grantCoversForGood, isPaidPlan, planFromKey, planKey, planName, planStatus } from "@/lib/plans";
import { ensureIssuerFooter } from "@/lib/issuer";
import { returnUrlFor } from "@/lib/origin";
import { legalGate, PRO_DOCUMENTS } from "@/lib/legal";

/** Switches between Pro and Network on Stripe's confirmation page, which shows the prorated amount. */
export async function POST(request) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  const body = await request.json().catch(() => null);
  const plan = planFromKey(body?.plan);
  if (!isPaidPlan(plan ?? "")) return fail("Choose Pro or Network");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, ...PLAN_FIELDS, stripeCustomerId: true, stripeSubscriptionId: true, deletedAt: true, deletionRequestedAt: true },
  });
  if (!user) return fail("Not signed in", 401);
  if (user.deletedAt || user.deletionRequestedAt) return fail("This account is being deleted", 409);
  if (!isPaidPlan(user.accountType) || !user.stripeSubscriptionId || !user.stripeCustomerId) return fail("Start a plan first", 409);
  if (grantCoversForGood(planStatus(user).grant, plan)) return fail(`${planName(plan)} is already included in your grant, with no end date`, 409);
  const gate = await legalGate(user.id, PRO_DOCUMENTS);
  if (gate) return gate;

  const returnUrl = returnUrlFor(body?.return_to, getBaseUrl(), "/dash/account");
  const done = new URL(returnUrl);
  done.searchParams.set("switched", planKey(plan));

  try {
    const stripe = getStripe();
    const subscription = await stripe.subscriptions.retrieve(user.stripeSubscriptionId);
    if (!ACTIVE_SUBSCRIPTION.has(subscription?.status)) return fail("Your plan is not active right now. Check your billing details first.", 409);
    if (subscription.cancel_at_period_end || subscription.cancel_at) return fail("Your plan is set to cancel. Renew it in billing before switching.", 409);
    if (planOfSubscription(subscription) === plan) return fail(`You are already on ${plan === "NETWORK" ? "Network" : "Pro"}`, 409);
    await ensureIssuerFooter(stripe, user.stripeCustomerId);
    const url = await planChangeUrl(stripe, {
      customer: user.stripeCustomerId,
      subscription,
      plan,
      returnUrl,
      doneUrl: done.toString(),
      configuration: await portalConfigId(stripe),
    });
    return ok({ url });
  } catch (error) {
    console.error("plan change failed:", error);
    return fail("Could not open the plan change", 502);
  }
}
