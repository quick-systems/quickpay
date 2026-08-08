import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured, getBaseUrl } from "@/lib/stripe";
import { getPortalConfigId } from "@/lib/subscription";
import { returnUrlFor } from "@/lib/origin";

/** Opens the Stripe billing portal so a Pro seller can manage or cancel. */
export async function POST(request) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { stripeCustomerId: true },
  });
  if (!user?.stripeCustomerId) return fail("No subscription to manage", 404);

  // Stripe drops the seller back wherever they opened the portal from, so
  // "Manage plan" behaves like a modal no matter which page carries it.
  const body = await request.json().catch(() => null);
  const returnUrl = returnUrlFor(body?.return_to, getBaseUrl(), "/dash/account");

  try {
    const portal = await getStripe().billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      configuration: await getPortalConfigId(),
      return_url: returnUrl,
    });
    return ok({ url: portal.url });
  } catch (error) {
    console.error("billing portal failed:", error);
    return fail("Could not open the billing portal", 502);
  }
}
