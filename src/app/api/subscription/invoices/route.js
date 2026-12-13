import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { billingDocuments } from "@/lib/billing-documents";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { stripeCustomerId: true, deletedAt: true },
  });
  if (!user || user.deletedAt) return fail("Not signed in", 401);
  if (!isStripeConfigured() || !user.stripeCustomerId) return ok({ customer: false, invoices: [], creditNotes: [] });

  try {
    const documents = await billingDocuments(getStripe(), user.stripeCustomerId);
    return ok({ customer: true, ...documents });
  } catch (error) {
    console.error("billing documents failed:", error?.code ?? error?.message ?? error);
    return fail("Could not load your invoices", 502);
  }
}
