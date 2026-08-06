import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";

export const dynamic = "force-dynamic";

/**
 * Marks a finished checkout as one the bot has already told the buyer about.
 * Body: { pay_link_id }. Authed by the shared bot secret.
 *
 * Kept separate from the poll so a bot that dies mid-update retries next tick
 * rather than leaving the buyer looking at a checkout that went nowhere.
 */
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

  const id = body?.pay_link_id;
  if (typeof id !== "string" || !id) {
    return Response.json({ error: true, message: "pay_link_id required" }, { status: 400 });
  }

  await prisma.payLink.updateMany({ where: { id }, data: { announced: true } });
  return Response.json({ error: false, announced: true });
}
