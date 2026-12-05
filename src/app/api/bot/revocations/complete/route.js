import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";

export const dynamic = "force-dynamic";

const RETRY_MS = 60 * 60 * 1000;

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
  if (!saleId) return Response.json({ error: true, message: "sale_id required" }, { status: 400 });

  if (typeof body.failed === "string" && body.failed) {
    await prisma.sale.updateMany({
      where: { id: saleId, roleRemovedAt: null },
      data: {
        deliveryError: `Could not remove the role: ${body.failed}`.slice(0, 300),
        roleExpiresAt: new Date(Date.now() + RETRY_MS),
      },
    });
    return Response.json({ error: false, retry: true });
  }

  await prisma.sale.updateMany({
    where: { id: saleId, roleRemovedAt: null },
    data: { roleRemovedAt: new Date() },
  });
  return Response.json({ error: false });
}
