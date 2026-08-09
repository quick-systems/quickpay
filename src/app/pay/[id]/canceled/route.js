import { markCheckout } from "@/lib/pay-link";
import { getBaseUrl } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  const { id } = await params;

  await markCheckout({ id }, "CANCELED");

  return new Response(null, {
    status: 302,
    headers: { Location: `${getBaseUrl()}/paid?canceled=1`, "Cache-Control": "no-store" },
  });
}
