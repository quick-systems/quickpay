import { prisma } from "@/lib/prisma";
import { getManageableGuilds } from "@/lib/discord";

/**
 * Confirms the signed-in user still manages a guild before letting them change
 * anything in it. Permission lives with Discord, so losing it there takes
 * effect here immediately.
 */
export async function assertGuildManager(guildId, userId) {
  const { guilds } = await getManageableGuilds(userId);
  const guild = guilds.find((candidate) => candidate.id === guildId);
  if (!guild) return null;

  const record = await prisma.guild.findUnique({
    where: { id: guildId },
    select: { id: true, botAdded: true },
  });

  return record?.botAdded ? { id: guildId, name: guild.name } : null;
}
