import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getManageableGuilds } from "@/lib/discord";

/**
 * Where Discord lands after the bot is added.
 *
 * The old dashboard bounced through a base64 "state" and a hash fragment read
 * by inline JavaScript. Discord returns `state` as a normal query parameter
 * here, so the guild is recorded and the user is sent straight to its page.
 */
export default async function BotAdded({ searchParams }) {
  const user = await requireUser();
  const { state, guild_id: guildIdParam } = await searchParams;

  const guildId = guildIdParam || state;
  if (!guildId) redirect("/dash");

  // Only record servers the user actually manages, so a crafted link cannot
  // attach someone else's server to this account.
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
