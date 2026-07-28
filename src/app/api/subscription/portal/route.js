import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured, getBaseUrl } from "@/lib/stripe";
import { getPortalConfigId } from "@/lib/subscription";

/** Opens the Stripe billing portal so a Pro seller can manage or cancel. */
export async function POST() {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { stripeCustomerId: true },
  });
  if (!user?.stripeCustomerId) return fail("No subscription to manage", 404);

  try {
    const portal = await getStripe().billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      configuration: await getPortalConfigId(),
      return_url: `${getBaseUrl()}/dash/account`,
    });
    return ok({ url: portal.url });
  } catch (error) {
    console.error("billing portal failed:", error);
    return fail("Could not open the billing portal", 502);
  }
}
