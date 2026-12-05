import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";

export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: true, message: "Body must be JSON" }, { status: 400 });
  }

  const id = typeof body?.pay_link_id === "string" ? body.pay_link_id : null;
  if (typeof id !== "string" || !id) {
    return Response.json({ error: true, message: "pay_link_id required" }, { status: 400 });
  }

  await prisma.payLink.updateMany({ where: { id }, data: { announced: true } });
  return Response.json({ error: false, announced: true });
}
