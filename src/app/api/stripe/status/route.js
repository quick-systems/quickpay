import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { isStripeConfigured } from "@/lib/stripe";
import { getAccountStatus } from "@/lib/stripe-connect";
import { feePercentForUser } from "@/lib/fees";
import { PLAN_FIELDS } from "@/lib/plans";

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { stripeAccountId: true, ...PLAN_FIELDS, feePercentOverride: true },
  });

  const feePercent = feePercentForUser(user);

  if (!isStripeConfigured()) return ok({ configured: false, connected: false, feePercent });
  if (!user?.stripeAccountId) return ok({ configured: true, connected: false, feePercent });

  try {
    const status = await getAccountStatus(user.stripeAccountId);
    return ok({ configured: true, connected: true, feePercent, ...status });
  } catch (error) {
    console.error("stripe status failed:", error);
    return fail("Could not read your Stripe account", 502);
  }
}
