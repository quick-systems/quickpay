import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getManageableGuilds } from "@/lib/discord";

export default async function BotAdded({ searchParams }) {
  const user = await requireUser();
  const { state, guild_id: guildIdParam } = await searchParams;

  const guildId = guildIdParam || state;
  if (!guildId) redirect("/dash");

  const { guilds } = await getManageableGuilds(user.id);
  const guild = guilds.find((candidate) => candidate.id === guildId);
  if (!guild) redirect("/dash");

  await prisma.guild.upsert({
    where: { id: guild.id },
    update: { name: guild.name, botAdded: true, ownerId: user.id },
    create: { id: guild.id, name: guild.name, botAdded: true, ownerId: user.id },
  });

  redirect(`/dash/guilds/${guild.id}`);
}
