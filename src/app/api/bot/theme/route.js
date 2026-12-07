import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";
import { publicBotTheme } from "@/lib/bot-theme";

export const dynamic = "force-dynamic";

const GUILD_ID = /^\d{5,25}$/;

export async function GET(request) {
  if (!checkBotSecret(request)) return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  const guildId = request.nextUrl.searchParams.get("guild_id");
  if (!guildId || !GUILD_ID.test(guildId)) return Response.json({ error: true, message: "guild_id required" }, { status: 400 });
  const guild = await prisma.guild.findUnique({ where: { id: guildId }, select: { botTheme: true, locale: true } });
  return Response.json({ error: false, theme: publicBotTheme(guild?.botTheme ?? null), locale: guild?.locale ?? "en" });
}
