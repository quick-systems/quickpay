import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";

export const dynamic = "force-dynamic";

/** The bot reports when it joins or leaves a server. Body: { guild_id, name, added }. */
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

  const guildId = body?.guild_id ? String(body.guild_id) : null;
  if (!guildId) return Response.json({ error: true, message: "guild_id required" }, { status: 400 });

  const added = body.added !== false;
  const name = typeof body.name === "string" ? body.name : null;

  await prisma.guild.upsert({
    where: { id: guildId },
    create: { id: guildId, name, botAdded: added },
    update: { botAdded: added, ...(name ? { name } : {}) },
  });

  return Response.json({ error: false });
}
