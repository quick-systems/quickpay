import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured, getBaseUrl } from "@/lib/stripe";
import { getOrCreateAccount } from "@/lib/stripe-connect";
import { legalGate, SELLER_DOCUMENTS } from "@/lib/legal";

export async function POST() {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  try {
    const user = await prisma.user.findUnique({ where: { id: session.user.id } });
    if (!user) return fail("Not signed in", 401);
    if (user.deletedAt || user.deletionRequestedAt) return fail("This account is being deleted", 409);
    const gate = await legalGate(user.id, SELLER_DOCUMENTS);
    if (gate) return gate;

    const accountId = await getOrCreateAccount(user);
    const baseUrl = getBaseUrl();

    const link = await getStripe().accountLinks.create({
      account: accountId,
      refresh_url: `${baseUrl}/dash/payouts?stripe=refresh`,
      return_url: `${baseUrl}/dash/payouts?stripe=return`,
      type: "account_onboarding",
    });

    return ok({ url: link.url });
  } catch (error) {
    console.error("stripe onboarding failed:", error);
    return fail("Could not start Stripe onboarding", 502);
  }
}
