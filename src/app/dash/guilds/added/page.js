import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireOwnWorkspace } from "@/lib/workspace";
import { getManageableGuilds } from "@/lib/discord";

export default async function BotAdded({ searchParams }) {
  const user = await requireOwnWorkspace();
  const { state, guild_id: guildIdParam } = await searchParams;

  const guildId = guildIdParam || state;
  if (!guildId) redirect("/dash");

  const { guilds } = await getManageableGuilds(user.id);
  const guild = guilds.find((candidate) => candidate.id === guildId);
  if (!guild) redirect("/dash");

  const saved = await prisma.guild.upsert({
    where: { id: guild.id },
    update: { name: guild.name, botAdded: true },
    create: { id: guild.id, name: guild.name, botAdded: true },
    select: { setupCompleted: true },
  });

  redirect(saved.setupCompleted ? `/dash/guilds/${guild.id}` : `/dash/guilds/${guild.id}/welcome`);
}
