import { prisma } from "@/lib/prisma";

const DISCORD_API = "https://discord.com/api/v10";

// Discord permission bits. MANAGE_GUILD is what the old dashboard required
// before letting someone configure a server.
const MANAGE_GUILD = 1n << 5n;
const ADMINISTRATOR = 1n << 3n;

export const BOT_CLIENT_ID = process.env.DISCORD_BOT_CLIENT_ID || process.env.DISCORD_CLIENT_ID;
// The bot's only privileged action is handing out a purchased role, so it needs
// Manage Roles (1 << 28 = 268435456) and nothing more - least privilege beats
// the old administrator invite. Override with DISCORD_BOT_PERMISSIONS if needed.
export const BOT_PERMISSIONS = process.env.DISCORD_BOT_PERMISSIONS || "268435456";

export function guildIconUrl(guild) {
  if (!guild.icon) return null;
  const ext = guild.icon.startsWith("a_") ? "gif" : "webp";
  return `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${ext}?size=128`;
}

/** Builds the bot invite, carrying the guild through so we can return to it. */
export function botInviteUrl(guildId, returnUrl) {
  const params = new URLSearchParams({
    client_id: BOT_CLIENT_ID ?? "",
    permissions: BOT_PERMISSIONS,
    scope: "bot",
    guild_id: guildId,
    disable_guild_select: "true",
  });

  if (returnUrl) {
    params.set("response_type", "code");
    params.set("redirect_uri", returnUrl);
    params.set("state", guildId);
  }

  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

/**
 * A usable Discord access token, refreshed when it has expired.
 *
 * Discord tokens last about a week. The old flow never noticed because it ran
 * the whole OAuth dance on every login; with persistent sessions the stored
 * token goes stale, so the refresh token is spent to get a new one rather than
 * asking the user to reconnect.
 */
async function getAccessToken(userId) {
  const account = await prisma.account.findFirst({
    where: { userId, provider: "discord" },
    select: { id: true, access_token: true, refresh_token: true, expires_at: true, scope: true },
  });

  if (!account) return null;

  // A token granted before the guilds scope existed will authenticate fine and
  // then 401 on the guilds endpoint, so treat it as needing a fresh sign-in.
  if (account.scope && !account.scope.split(" ").includes("guilds")) return null;

  const expiresAt = (account.expires_at ?? 0) * 1000;
  const stillValid = account.access_token && expiresAt > Date.now() + 60_000;
  if (stillValid) return account.access_token;
  if (!account.refresh_token) return account.access_token ?? null;

  try {
    const response = await fetch(`${DISCORD_API}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID ?? "",
        client_secret: process.env.DISCORD_CLIENT_SECRET ?? "",
        grant_type: "refresh_token",
        refresh_token: account.refresh_token,
      }),
    });

    if (!response.ok) return null;

    const data = await response.json();
    if (!data.access_token) return null;

    await prisma.account.update({
      where: { id: account.id },
      data: {
        access_token: data.access_token,
        // Discord rotates refresh tokens, so keep whichever came back.
        refresh_token: data.refresh_token ?? account.refresh_token,
        expires_at: Math.floor(Date.now() / 1000) + (data.expires_in ?? 604800),
      },
    });

    return data.access_token;
  } catch (error) {
    console.error("discord token refresh failed:", error);
    return null;
  }
}

/**
 * Servers the user can actually configure.
 *
 * The old dashboard read a `member_guilds` JSON column that a separate auth
 * service kept up to date, which went stale whenever someone joined or left a
 * server. This asks Discord directly using the token stored at sign-in.
 */
export async function getManageableGuilds(userId) {
  const accessToken = await getAccessToken(userId);
  if (!accessToken) return { guilds: [], reauthorise: true };

  const response = await fetch(`${DISCORD_API}/users/@me/guilds`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    // Discord rate limits this endpoint hard; a short cache keeps the dashboard
    // snappy without going stale in any way that matters.
    next: { revalidate: 60 },
  });

  if (!response.ok) {
    // 401 means the stored token expired, so the user has to sign in again.
    return { guilds: [], reauthorise: response.status === 401 };
  }

  const all = await response.json();
  if (!Array.isArray(all)) return { guilds: [], reauthorise: false };

  const manageable = all.filter((guild) => {
    if (guild.owner) return true;
    try {
      const permissions = BigInt(guild.permissions ?? "0");
      return (permissions & MANAGE_GUILD) === MANAGE_GUILD || (permissions & ADMINISTRATOR) === ADMINISTRATOR;
    } catch {
      return false;
    }
  });

  return { guilds: manageable, reauthorise: false };
}

/**
 * Merges Discord's list with our own records so the dashboard knows which
 * servers already have the bot.
 */
export async function getGuildsWithBotState(userId) {
  const { guilds, reauthorise } = await getManageableGuilds(userId);
  if (guilds.length === 0) return { guilds: [], reauthorise };

  const known = await prisma.guild.findMany({
    where: { id: { in: guilds.map((guild) => guild.id) } },
    select: {
      id: true,
      botAdded: true,
      subscribed: true,
      setupCompleted: true,
      _count: { select: { products: true } },
    },
  });

  const byId = new Map(known.map((guild) => [guild.id, guild]));

  return {
    reauthorise,
    guilds: guilds
      .map((guild) => {
        const record = byId.get(guild.id);
        return {
          id: guild.id,
          name: guild.name,
          icon: guildIconUrl(guild),
          botAdded: Boolean(record?.botAdded),
          subscribed: Boolean(record?.subscribed),
          setupCompleted: Boolean(record?.setupCompleted),
          productCount: record?._count.products ?? 0,
        };
      })
      // Servers that already run the bot are the ones people come back for.
      .sort((a, b) => Number(b.botAdded) - Number(a.botAdded) || a.name.localeCompare(b.name)),
  };
}
