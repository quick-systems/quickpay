import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/** Refunds one of the seller's sales through Stripe (on their connected account). */
export async function POST(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  const { id } = await params;
  const sale = await prisma.sale.findFirst({
    where: { id, sellerId: session.user.id },
    select: { id: true, amount: true, paymentIntentId: true, refundedAt: true },
  });
  if (!sale) return fail("Unknown sale", 404);
  if (sale.refundedAt) return fail("This sale has already been refunded", 409);
  if (!sale.paymentIntentId || Number(sale.amount) <= 0) {
    return fail("This sale has no payment to refund", 422);
  }

  // The seller is the signed-in user, so their connected account is the target.
  const seller = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { stripeAccountId: true },
  });
  if (!seller?.stripeAccountId) return fail("No connected Stripe account", 409);

  try {
    await getStripe().refunds.create(
      { payment_intent: sale.paymentIntentId, refund_application_fee: true },
      { stripeAccount: seller.stripeAccountId }
    );
  } catch (e) {
    console.error("refund failed:", e);
    return fail("Stripe could not process the refund", 502);
  }

  // The charge.refunded webhook also sets this; set it now so the UI updates
  // immediately without waiting for the event.
  await prisma.sale.update({ where: { id: sale.id }, data: { refundedAt: new Date() } });
  return ok({ refunded: true });
}
