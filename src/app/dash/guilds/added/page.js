import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireOwnWorkspace } from "@/lib/workspace";
import { getManageableGuilds } from "@/lib/discord";
import { checkInviteState } from "@/lib/bot-invite-state";
import { rateLimit } from "@/lib/rate-limit";

const GUILD_ID = /^\d{15,21}$/;
// Each return asks Discord for the user's servers, so one account gets this many per window, valid or not; past it
// the page leads to the dashboard and changes nothing. Adding a bot takes one visit.
const BOT_ADDED_LIMIT = { limit: 20, windowMs: 10 * 60_000, failClosed: true };

// Discord sends the user here after the bot was added (a cross-site navigation, so no Sec-Fetch-Site check). The
// server is only marked as having the bot when the state is one this app signed for this user and this server in
// their own dashboard, and Discord names the same server: a link made up elsewhere, a cancelled authorisation (no
// guild_id) or an add-bot link from before signed states changes nothing and just leads to the server's page, where
// the bot's own report (/api/bot/guild) is what shows it as added.
export default async function BotAdded({ searchParams }) {
  const user = await requireOwnWorkspace();
  const { state, guild_id: guildIdParam } = await searchParams;
  if (!(await rateLimit(`bot-added:${user.id}`, BOT_ADDED_LIMIT)).ok) redirect("/dash");
  const named = typeof guildIdParam === "string" && GUILD_ID.test(guildIdParam) ? guildIdParam : null;

  const guildId = checkInviteState(state, user.id);
  if (!guildId || !named || named !== guildId) redirect(named ? `/dash/guilds/${named}` : "/dash");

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
