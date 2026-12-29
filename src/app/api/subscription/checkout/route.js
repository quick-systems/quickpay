import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured, getBaseUrl } from "@/lib/stripe";
import { ACTIVE_SUBSCRIPTION, liveSubscriptions, planCheckoutParams, planPriceId } from "@/lib/plan-billing";
import { PLAN_FIELDS, grantCoversForGood, isPaidPlan, planCurrency, planFromKey, planKey, planName, planStatus } from "@/lib/plans";
import { ensureIssuerFooter } from "@/lib/issuer";
import { returnUrlFor } from "@/lib/origin";
import { legalGate, PRO_DOCUMENTS } from "@/lib/legal";

const ALREADY_SUBSCRIBED = "You already have a plan. Switch or cancel it from your account page.";
// A live subscription whose last payment failed: a second one would bill twice, the card is what needs fixing.
const PAYMENT_DUE = "Your plan is not active right now. Check your billing details first.";
const APP = "quickpay";

async function billingCustomer(stripe, user) {
  if (user.stripeCustomerId) return user.stripeCustomerId;
  const customer = await stripe.customers.create(
    { email: user.email || undefined, metadata: { userId: user.id } },
    { idempotencyKey: `quickpay-pro-customer:${user.id}` }
  );
  const saved = await prisma.user.updateMany({
    where: { id: user.id, stripeCustomerId: null, deletedAt: null },
    data: { stripeCustomerId: customer.id },
  });
  if (saved.count) return customer.id;
  const current = await prisma.user.findUnique({ where: { id: user.id }, select: { stripeCustomerId: true } });
  return current?.stripeCustomerId || null;
}

async function expireOpenCheckouts(stripe, customer, userId) {
  const list = await stripe.checkout.sessions.list({ customer, status: "open", limit: 100 });
  for (const open of list?.data ?? []) {
    if (open?.mode !== "subscription" || !planFromKey(open.metadata?.plan) || open.metadata?.userId !== userId) continue;
    await stripe.checkout.sessions.expire(open.id).catch(() => null);
  }
}

export async function POST(request) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  const body = await request.json().catch(() => null);
  const plan = planFromKey(body?.plan ?? "pro");
  const currency = planCurrency(body?.currency ?? "USD");
  if (!isPaidPlan(plan ?? "")) return fail("Choose Pro or Network");
  if (!currency) return fail("Choose PLN, EUR or USD");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, ...PLAN_FIELDS, stripeCustomerId: true, deletedAt: true, deletionRequestedAt: true },
  });
  if (!user) return fail("Not signed in", 401);
  if (user.deletedAt || user.deletionRequestedAt) return fail("This account is being deleted", 409);
  if (isPaidPlan(user.accountType)) return fail(ALREADY_SUBSCRIBED, 409);
  if (grantCoversForGood(planStatus(user).grant, plan)) return fail(`${planName(plan)} is already included in your grant, with no end date`, 409);
  const gate = await legalGate(user.id, PRO_DOCUMENTS);
  if (gate) return gate;

  const base = getBaseUrl();
  const cancelUrl = returnUrlFor(body?.return_to, base, "/dash/account");
  const success = new URL(cancelUrl);
  success.searchParams.set("checkout", planKey(plan));

  try {
    const stripe = getStripe();
    const customer = await billingCustomer(stripe, user);
    if (!customer) return fail("This account is being deleted", 409);
    const live = await liveSubscriptions(stripe, customer);
    if (live.length) return fail(live.some((sub) => ACTIVE_SUBSCRIPTION.has(sub.status)) ? ALREADY_SUBSCRIBED : PAYMENT_DUE, 409);
    await expireOpenCheckouts(stripe, customer, user.id);
    await ensureIssuerFooter(stripe, customer);

    const price = await planPriceId(stripe, plan, currency);
    const checkout = await stripe.checkout.sessions.create(
      planCheckoutParams({ plan, price, customer, userId: user.id, app: APP, successUrl: success.toString(), cancelUrl })
    );
    return ok({ url: checkout.url });
  } catch (error) {
    console.error("subscription checkout failed:", error);
    return fail("Could not start checkout", 502);
  }
}
