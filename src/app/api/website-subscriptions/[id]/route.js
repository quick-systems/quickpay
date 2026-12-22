import { apiWorkspace, recordTeamEvent } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { isStripeConfigured } from "@/lib/stripe";
import { ROW_SELECT } from "@/lib/website-subscription-sync";
import { SUBSCRIBER_ACTIONS, SUBSCRIBER_PERMISSION, changeWebsiteSubscription } from "@/lib/website-subscription-manage";

export const dynamic = "force-dynamic";

// Cancels, resumes or refunds one website subscriber, on the Stripe account the subscription pays.
export async function POST(request, { params }) {
  const workspace = await apiWorkspace(SUBSCRIBER_PERMISSION);
  if (workspace.response) return workspace.response;
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  if (!SUBSCRIBER_ACTIONS.includes(body?.action)) return fail("Unknown action");

  const { id } = await params;
  const row = await prisma.websiteSubscription.findFirst({ where: { id, sellerId: workspace.sellerId }, select: ROW_SELECT });
  if (!row) return fail("Unknown subscription", 404);
  const seller = await prisma.user.findUnique({ where: { id: workspace.sellerId }, select: { stripeAccountId: true } });
  if (!seller?.stripeAccountId || seller.stripeAccountId !== row.stripeAccountId) {
    return fail("This subscription pays a Stripe account that is no longer connected to you", 409);
  }

  try {
    const result = await changeWebsiteSubscription(row, body.action);
    if (result.error) return fail(result.error, result.status ?? 400);
    if (!workspace.own) {
      await recordTeamEvent(prisma, {
        sellerId: workspace.sellerId,
        actorId: workspace.userId,
        action: body.action === "refund_and_cancel" ? "sale.refund" : "subscription.change",
        detail: { subscriptionId: row.id, action: body.action, ...(result.refunded ? { saleId: result.refunded } : {}) },
      });
    }
    return ok({ status: result.row.status, cancelAtPeriodEnd: result.row.cancelAtPeriodEnd, refunded: Boolean(result.refunded) });
  } catch (error) {
    console.error(`website subscriber action ${body.action} on ${row.id} failed:`, error?.code ?? error?.message ?? error);
    return fail("Stripe could not change the subscription. Try again in a moment.", 502);
  }
}
