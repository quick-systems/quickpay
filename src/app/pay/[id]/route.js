import { prisma } from "@/lib/prisma";
import { getBaseUrl } from "@/lib/stripe";

export const dynamic = "force-dynamic";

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
