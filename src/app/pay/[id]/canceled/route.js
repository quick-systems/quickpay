import { markCheckout } from "@/lib/pay-link";
import { getBaseUrl } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/**
 * Stripe's cancel_url for a bot checkout.
 *
 * Backing out of checkout tells Stripe nothing, so this redirect is the only
 * signal that it happened. Recording it here is what lets the bot flip the
 * buyer's Discord message from "Almost there" to "Payment canceled".
 *
 * The link stays usable: the session is still live, and a buyer who changes
 * their mind can open it again.
 */
export async function GET(request, { params }) {
  const { id } = await params;

  await markCheckout({ id }, "CANCELED");

  return new Response(null, {
    status: 302,
    headers: { Location: `${getBaseUrl()}/paid?canceled=1`, "Cache-Control": "no-store" },
  });
}
