import { prisma } from "@/lib/prisma";
import { markCheckout } from "@/lib/pay-link";
import { getBaseUrl } from "@/lib/stripe";
import { askedLocale } from "@/lib/buyer-locale";
import { isLocale } from "@/lib/locales";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  const { id } = await params;

  const [link] = await Promise.all([
    prisma.payLink.findUnique({ where: { id }, select: { guildId: true } }).catch(() => null),
    markCheckout({ id }, "CANCELED"),
  ]);

  const asked = askedLocale(new URL(request.url).searchParams);
  const target = new URL("/paid", getBaseUrl());
  target.searchParams.set("canceled", "1");
  if (asked) target.searchParams.set("lang", asked);
  if (link?.guildId && /^\d{5,25}$/.test(link.guildId)) {
    target.searchParams.set("guild", link.guildId);
    const guild = await prisma.guild.findUnique({ where: { id: link.guildId }, select: { locale: true } }).catch(() => null);
    if (!asked && guild && isLocale(guild.locale) && guild.locale !== "en") target.searchParams.set("lang", guild.locale);
  }

  return new Response(null, {
    status: 302,
    headers: { Location: target.toString(), "Cache-Control": "no-store" },
  });
}
