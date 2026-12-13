import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { isStripeConfigured } from "@/lib/stripe";
import { ROW_SELECT } from "@/lib/role-subscription-sync";
import { SUBSCRIBER_ACTIONS, changeRoleSubscription } from "@/lib/role-subscription-manage";

export const dynamic = "force-dynamic";

// Cancels, resumes or refunds one subscriber. Only the account the subscription pays can do it.
export async function POST(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  if (!isStripeConfigured()) return fail("Payments are not configured", 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  if (!SUBSCRIBER_ACTIONS.includes(body?.action)) return fail("Unknown action");

  const { id } = await params;
  const row = await prisma.roleSubscription.findFirst({ where: { id, sellerId: session.user.id }, select: ROW_SELECT });
  if (!row) return fail("Unknown subscription", 404);
  const seller = await prisma.user.findUnique({ where: { id: session.user.id }, select: { stripeAccountId: true } });
  if (!seller?.stripeAccountId || seller.stripeAccountId !== row.stripeAccountId) {
    return fail("This subscription pays a Stripe account that is no longer connected to you", 409);
  }

  try {
    const result = await changeRoleSubscription(row, body.action);
    if (result.error) return fail(result.error, result.status ?? 400);
    return ok({ status: result.row.status, cancelAtPeriodEnd: result.row.cancelAtPeriodEnd, refunded: Boolean(result.refunded) });
  } catch (error) {
    console.error(`subscriber action ${body.action} on ${row.id} failed:`, error?.code ?? error?.message ?? error);
    return fail("Stripe could not change the subscription. Try again in a moment.", 502);
  }
}
