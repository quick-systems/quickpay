import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { buyerInvoicesFor, setBuyerInvoices } from "@/lib/billing-documents";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return ok({ connected: false, buyerInvoices: false });

  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { stripeAccountId: true } });
  if (!user?.stripeAccountId) return ok({ connected: false, buyerInvoices: false });
  return ok({ connected: true, buyerInvoices: await buyerInvoicesFor(getStripe(), user.stripeAccountId) });
}

export async function POST(request) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  const body = await request.json().catch(() => null);
  if (typeof body?.enabled !== "boolean") return fail("enabled must be true or false");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { stripeAccountId: true, deletedAt: true, deletionRequestedAt: true },
  });
  if (!user || user.deletedAt) return fail("Not signed in", 401);
  if (user.deletionRequestedAt) return fail("This account is being deleted", 409);
  if (!user.stripeAccountId) return fail("Connect Stripe first", 409);

  try {
    const buyerInvoices = await setBuyerInvoices(getStripe(), user.stripeAccountId, body.enabled);
    return ok({ buyerInvoices });
  } catch (error) {
    console.error("buyer invoice setting failed:", error?.code ?? error?.message ?? error);
    return fail("Stripe did not save the setting. Try again in a moment.", 502);
  }
}
