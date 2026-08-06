import { prisma } from "@/lib/prisma";
import { getBaseUrl } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/**
 * Sends a buyer from a short link to their Stripe checkout page.
 *
 * An unknown or expired id lands on /paid rather than a 404: by the time one
 * turns up the session behind it is gone, and the buyer needs telling to run
 * /buy again, not a dead end.
 */
export async function GET(request, { params }) {
  const { id } = await params;

  const link = await prisma.payLink
    .findUnique({ where: { id }, select: { url: true, expiresAt: true } })
    .catch(() => null);

  const target =
    link && link.expiresAt > new Date() ? link.url : `${getBaseUrl()}/paid?expired=1`;

  // Never cached: the link is single-purpose and expires.
  return new Response(null, {
    status: 302,
    headers: { Location: target, "Cache-Control": "no-store" },
  });
}
