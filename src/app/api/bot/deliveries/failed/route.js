import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";
import { nextAttemptAt } from "@/lib/deliveries";

export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const saleId = typeof body?.sale_id === "string" ? body.sale_id : null;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!saleId || !reason) {
    return Response.json({ error: true, message: "sale_id and reason required" }, { status: 400 });
  }

  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    select: { id: true, delivered: true, deliveryAttempts: true },
  });
  if (!sale) return Response.json({ error: true, message: "Unknown sale" }, { status: 404 });
  if (sale.delivered) return Response.json({ error: false, recorded: false });

  const transient = body.transient === true;
  await prisma.sale.updateMany({
    where: { id: saleId, delivered: false },
    data: transient
      ? { nextAttemptAt: nextAttemptAt(sale.deliveryAttempts) }
      : {
          deliveryError: reason.slice(0, 300),
          deliveryAttempts: { increment: 1 },
          nextAttemptAt: nextAttemptAt(sale.deliveryAttempts + 1),
        },
  });
  return Response.json({ error: false, recorded: true });
}
