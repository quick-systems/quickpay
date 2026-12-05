import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";
import { normaliseRoles } from "@/lib/roles";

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

  const guildId = body?.guild_id ? String(body.guild_id) : null;
  if (!guildId) return Response.json({ error: true, message: "guild_id required" }, { status: 400 });

  const roles = normaliseRoles(body.roles);
  const raw = body.bot_position;
  const botPosition = raw == null || raw === "" || !Number.isFinite(Number(raw)) ? null : Math.trunc(Number(raw));
  const name = typeof body.name === "string" ? body.name.slice(0, 100) : null;

  await prisma.guild.upsert({
    where: { id: guildId },
    create: { id: guildId, name, botAdded: true, roles, botRolePosition: botPosition, rolesSyncedAt: new Date() },
    update: {
      roles,
      rolesSyncedAt: new Date(),
      botAdded: true,
      ...(botPosition !== null ? { botRolePosition: botPosition } : {}),
      ...(name ? { name } : {}),
    },
  });

  return Response.json({ error: false, roles: roles.length });
}
