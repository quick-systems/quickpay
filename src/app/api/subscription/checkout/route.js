import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured, getBaseUrl } from "@/lib/stripe";
import { getProPriceId, LIVE_SUBSCRIPTION } from "@/lib/subscription";
import { returnUrlFor } from "@/lib/origin";
import { legalGate, PRO_DOCUMENTS } from "@/lib/legal";
import { proCheckoutBilling } from "@/lib/billing-documents";

const ALREADY_SUBSCRIBED = "You already have a Pro subscription. Manage it from your account page.";

async function proCustomer(stripe, user) {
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

async function hasLiveSubscription(stripe, customer) {
  const list = await stripe.subscriptions.list({ customer, status: "all", limit: 100 });
  return (list?.data ?? []).some((sub) => LIVE_SUBSCRIPTION.has(sub?.status));
}

async function expireOpenCheckouts(stripe, customer, userId) {
  const list = await stripe.checkout.sessions.list({ customer, status: "open", limit: 100 });
  for (const open of list?.data ?? []) {
    if (open?.mode !== "subscription" || open.metadata?.plan !== "pro" || open.metadata?.userId !== userId) continue;
    await stripe.checkout.sessions.expire(open.id).catch(() => null);
  }
}

export async function POST(request) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, accountType: true, stripeCustomerId: true, deletedAt: true, deletionRequestedAt: true },
  });
  if (!user) return fail("Not signed in", 401);
  if (user.deletedAt || user.deletionRequestedAt) return fail("This account is being deleted", 409);
  if (user.accountType === "PRO") return fail("You are already on Pro");
  const gate = await legalGate(user.id, PRO_DOCUMENTS);
  if (gate) return gate;

  const base = getBaseUrl();

  const body = await request.json().catch(() => null);
  const cancelUrl = returnUrlFor(body?.return_to, base, "/dash/account");
  const success = new URL(cancelUrl);
  success.searchParams.set("pro", "1");

  try {
    const stripe = getStripe();
    const customer = await proCustomer(stripe, user);
    if (!customer) return fail("This account is being deleted", 409);
    if (await hasLiveSubscription(stripe, customer)) return fail(ALREADY_SUBSCRIBED, 409);
    await expireOpenCheckouts(stripe, customer, user.id);

    const price = await getProPriceId();
    const checkout = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price, quantity: 1 }],
      customer,
      client_reference_id: user.id,
      metadata: { userId: user.id, plan: "pro" },
      subscription_data: { metadata: { userId: user.id } },
      allow_promotion_codes: true,
      ...proCheckoutBilling(),
      success_url: success.toString(),
      cancel_url: cancelUrl,
    });

    return ok({ url: checkout.url });
  } catch (error) {
    console.error("subscription checkout failed:", error);
    return fail("Could not start checkout", 502);
  }
}
