import { prisma } from "@/lib/prisma";
import { markCheckout } from "@/lib/pay-link";
import { getBaseUrl } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  const { id } = await params;

  const [link] = await Promise.all([
    prisma.payLink.findUnique({ where: { id }, select: { guildId: true } }).catch(() => null),
    markCheckout({ id }, "CANCELED"),
  ]);

  const target = new URL("/paid", getBaseUrl());
  target.searchParams.set("canceled", "1");
  if (link?.guildId && /^\d{5,25}$/.test(link.guildId)) target.searchParams.set("guild", link.guildId);

  return new Response(null, {
    status: 302,
    headers: { Location: target.toString(), "Cache-Control": "no-store" },
  });
}
