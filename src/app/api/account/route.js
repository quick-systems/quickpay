import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

/**
 * Deletes the signed-in user's quickpay account.
 *
 * A typed confirmation ("DELETE") is required in the body so this cannot happen
 * from a single stray request. Everything the user owns cascades from the row.
 */
export async function DELETE(request) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  if (body?.confirm !== "DELETE") {
    return fail("Type DELETE to confirm", 422);
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, stripeAccountId: true },
  });
  if (!user) return fail("Not signed in", 401);

  // Best-effort: detach the connected Stripe account. It is the seller's own
  // account, so it is not deleted, only unlinked. Never block deletion on this.
  if (user.stripeAccountId && isStripeConfigured()) {
    try {
      await getStripe().accounts.update(user.stripeAccountId, {
        metadata: { quickpay_user: "" },
      });
    } catch (error) {
      console.error("could not detach stripe account on delete:", error);
    }
  }

  // Sessions, websites, guilds, sales and everything else cascade from the user.
  await prisma.user.delete({ where: { id: user.id } });

  return ok({ deleted: true });
}
