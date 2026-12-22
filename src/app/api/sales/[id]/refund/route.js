import { prisma } from "@/lib/prisma";
import { apiWorkspace, recordTeamEvent } from "@/lib/workspace";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { logRefundFailure, refundAlreadyDone, refundFailureMessage, refundPayment } from "@/lib/refunds";
import { creditRefunds } from "@/lib/billing-documents";

export const dynamic = "force-dynamic";

async function unsuccessfulRefunds(paymentIntentId, stripeAccount) {
  try {
    const list = await getStripe().refunds.list({ payment_intent: paymentIntentId, limit: 100 }, { stripeAccount });
    return (list?.data ?? []).filter((refund) => refund.status === "failed" || refund.status === "canceled").length;
  } catch {
    return 0;
  }
}

/** Refunds one of the seller's sales through Stripe (on their connected account). */
export async function POST(request, { params }) {
  const workspace = await apiWorkspace("sales.refund");
  if (workspace.response) return workspace.response;
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  const { id } = await params;
  const sale = await prisma.sale.findFirst({
    where: { id, sellerId: workspace.sellerId },
    select: { id: true, amount: true, paymentIntentId: true, refundedAt: true },
  });
  if (!sale) return fail("Unknown sale", 404);
  if (sale.refundedAt) return fail("This sale has already been refunded", 409);
  if (!sale.paymentIntentId || Number(sale.amount) <= 0) {
    return fail("This sale has no payment to refund", 422);
  }

  // The workspace's seller owns the sale, so their connected account is the target.
  const seller = await prisma.user.findUnique({
    where: { id: workspace.sellerId },
    select: { stripeAccountId: true },
  });
  if (!seller?.stripeAccountId) return fail("No connected Stripe account", 409);

  // A refund that failed or was canceled leaves the sale refundable again. Stripe answers a repeated idempotency key
  // with the first refund for 24 hours, so a new attempt after a failure needs its own key.
  const unsuccessful = await unsuccessfulRefunds(sale.paymentIntentId, seller.stripeAccountId);

  try {
    await refundPayment(getStripe(), {
      paymentIntentId: sale.paymentIntentId,
      stripeAccount: seller.stripeAccountId,
      idempotencyKey: unsuccessful ? `sale-refund-${sale.id}:after-${unsuccessful}` : `sale-refund-${sale.id}`,
    });
  } catch (e) {
    if (!refundAlreadyDone(e)) {
      logRefundFailure(e, sale.id);
      return fail(refundFailureMessage(e), 502);
    }
  }

  await creditRefunds(getStripe(), { paymentIntentId: sale.paymentIntentId, stripeAccount: seller.stripeAccountId }).catch((error) =>
    console.error(`credit note for sale ${sale.id} failed:`, error?.code ?? error?.message ?? error)
  );

  if (!workspace.own) {
    await recordTeamEvent(prisma, { sellerId: workspace.sellerId, actorId: workspace.userId, action: "sale.refund", detail: { saleId: sale.id } });
  }

  // charge.refunded records completion and sends notifications after Stripe confirms it.
  return ok({ pending: true });
}
