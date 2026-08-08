import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured, getBaseUrl } from "@/lib/stripe";
import { getProPriceId } from "@/lib/subscription";
import { returnUrlFor } from "@/lib/origin";

/** Starts Stripe Checkout for the Pro monthly subscription. */
export async function POST(request) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, accountType: true, stripeCustomerId: true },
  });
  if (!user) return fail("Not signed in", 401);
  if (user.accountType === "PRO") return fail("You are already on Pro");

  const base = getBaseUrl();

  // Both ends of Checkout land back on the page the seller upgraded from, so
  // whichever page offered Pro is the one that confirms it.
  const body = await request.json().catch(() => null);
  const cancelUrl = returnUrlFor(body?.return_to, base, "/dash/account");
  // ?pro=1 is what tells the page to show the welcome toast.
  const success = new URL(cancelUrl);
  success.searchParams.set("pro", "1");

  try {
    const price = await getProPriceId();
    const checkout = await getStripe().checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price, quantity: 1 }],
      // Reuse the customer if we already have one, else let Stripe create it
      // from the email.
      customer: user.stripeCustomerId || undefined,
      customer_email: user.stripeCustomerId ? undefined : user.email || undefined,
      client_reference_id: user.id,
      metadata: { userId: user.id, plan: "pro" },
      subscription_data: { metadata: { userId: user.id } },
      allow_promotion_codes: true,
      success_url: success.toString(),
      cancel_url: cancelUrl,
    });

    return ok({ url: checkout.url });
  } catch (error) {
    console.error("subscription checkout failed:", error);
    return fail("Could not start checkout", 502);
  }
}
