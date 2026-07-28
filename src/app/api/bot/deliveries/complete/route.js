import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";

export const dynamic = "force-dynamic";

/** Marks a Discord purchase delivered once the bot has handed it out. */
export async function POST(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    // fall through to the missing-id check
  }

  const saleId = body?.sale_id;
  if (!saleId) return Response.json({ error: true, message: "sale_id required" }, { status: 400 });

  const sale = await prisma.sale.findUnique({ where: { id: saleId }, select: { id: true, delivered: true } });
  if (!sale) return Response.json({ error: true, message: "Unknown sale" }, { status: 404 });

  if (!sale.delivered) {
    await prisma.sale.update({ where: { id: saleId }, data: { delivered: true, deliveredAt: new Date() } });
  }

  return Response.json({ error: false });
}
