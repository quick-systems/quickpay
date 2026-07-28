import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Downloads everything quickpay stores about the signed-in seller as JSON.
 * A GET so a plain download link works. Secrets (API keys, Stripe ids) are not
 * included.
 */
export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) return new Response("Not signed in", { status: 401 });

  const uid = session.user.id;

  const [user, guilds, websites, sales] = await Promise.all([
    prisma.user.findUnique({
      where: { id: uid },
      select: { id: true, name: true, email: true, accountType: true, createdAt: true },
    }),
    prisma.guild.findMany({
      where: { ownerId: uid },
      select: {
        id: true,
        name: true,
        botAdded: true,
        products: { select: { id: true, name: true, price: true, currency: true } },
        discountCodes: { select: { code: true, percentOff: true, usedCount: true, maxUses: true } },
      },
    }),
    prisma.website.findMany({
      where: { ownerId: uid },
      select: {
        id: true,
        domain: true,
        buttons: { select: { id: true, name: true, price: true, currency: true } },
      },
    }),
    prisma.sale.findMany({
      where: { sellerId: uid },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        source: true,
        itemName: true,
        amount: true,
        currency: true,
        customerEmail: true,
        refundedAt: true,
        createdAt: true,
      },
    }),
  ]);

  const data = {
    exportedAt: new Date().toISOString(),
    account: {
      id: user?.id,
      name: user?.name,
      email: user?.email,
      plan: user?.accountType === "PRO" ? "Pro" : "Free",
      createdAt: user?.createdAt,
    },
    guilds,
    websites,
    sales,
  };

  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": 'attachment; filename="quickpay-data.json"',
    },
  });
}
