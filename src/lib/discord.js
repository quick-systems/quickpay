import { createHash } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { inviteState } from "@/lib/bot-invite-state";

const DISCORD_API = "https://discord.com/api/v10";

const MANAGE_GUILD = 1n << 5n;
const ADMINISTRATOR = 1n << 3n;

export const BOT_CLIENT_ID = process.env.DISCORD_BOT_CLIENT_ID || process.env.DISCORD_CLIENT_ID;
export const BOT_PERMISSIONS = process.env.DISCORD_BOT_PERMISSIONS || "268435456";

export function guildIconUrl(guild) {
  if (!guild.icon) return null;
  const ext = guild.icon.startsWith("a_") ? "gif" : "webp";
  return `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${ext}?size=128`;
}

// With a returnUrl Discord sends the user back to /dash/guilds/added, with a state signed for this user and server.
export function botInviteUrl(guildId, returnUrl, userId) {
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
    const state = inviteState(guildId, userId);
    if (state) params.set("state", state);
  }

  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

async function getAccessToken(userId) {
  const account = await prisma.account.findFirst({
    where: { userId, provider: "discord" },
    select: { id: true, access_token: true, refresh_token: true, expires_at: true, scope: true },
  });

  if (!account) return null;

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
        refresh_token: data.refresh_token ?? account.refresh_token,
        expires_at: Math.floor(Date.now() / 1000) + (data.expires_in ?? 604800),
      },
    });

    return data.access_token;
  } catch (error) {
    console.error("discord token refresh failed:", error?.code ?? error?.message ?? "unknown error");
    return null;
  }
}

export const GUILD_LIST_MAX_AGE_MS = 60_000;
const GUILD_LIST_CACHE_SIZE = 1000;
const guildLists = new Map();

const guildListKey = (userId, accessToken) =>
  `${userId}:${createHash("sha256").update(String(accessToken)).digest("hex")}`;

function cachedGuildList(key, now) {
  const entry = guildLists.get(key);
  if (!entry) return null;
  if (now - entry.at > GUILD_LIST_MAX_AGE_MS || entry.at > now) {
    guildLists.delete(key);
    return null;
  }
  return entry.all;
}

function rememberGuildList(key, all, now) {
  guildLists.delete(key);
  if (guildLists.size >= GUILD_LIST_CACHE_SIZE) guildLists.delete(guildLists.keys().next().value);
  guildLists.set(key, { at: now, all });
}

function forgetGuildLists(userId) {
  for (const key of guildLists.keys()) {
    if (key.startsWith(`${userId}:`)) guildLists.delete(key);
  }
}

export const GUILD_LIST_RETRY_MAX_MS = 3_000;

async function retryAfterMs(response) {
  const raw = response.headers.get("retry-after");
  const header = raw === null || raw.trim() === "" ? NaN : Number(raw);
  if (Number.isFinite(header) && header >= 0) return header * 1000;
  try {
    const body = await response.clone().json();
    const seconds = Number(body?.retry_after);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
  } catch {
    return null;
  }
}

async function fetchGuildList(accessToken) {
  const request = () =>
    fetch(`${DISCORD_API}/users/@me/guilds`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
  const response = await request();
  if (response.status !== 429) return response;
  const wait = await retryAfterMs(response);
  if (wait === null || wait > GUILD_LIST_RETRY_MAX_MS) return response;
  await new Promise((resolve) => setTimeout(resolve, Math.ceil(wait)));
  return request();
}

export async function getManageableGuilds(userId, { fresh = false } = {}) {
  const accessToken = await getAccessToken(userId);
  if (!accessToken) {
    forgetGuildLists(userId);
    return { guilds: [], reauthorise: true };
  }

  const key = guildListKey(userId, accessToken);
  let all = fresh ? null : cachedGuildList(key, Date.now());
  if (!all) {
    let response;
    try {
      response = await fetchGuildList(accessToken);
    } catch (error) {
      console.error("discord guild list failed:", error?.message || error);
      forgetGuildLists(userId);
      return { guilds: [], reauthorise: false, unavailable: true };
    }

    if (!response.ok) {
      forgetGuildLists(userId);
      if (response.status === 401) return { guilds: [], reauthorise: true };
      console.error(`discord guild list answered ${response.status}`);
      return { guilds: [], reauthorise: false, unavailable: response.status === 429 || response.status >= 500 };
    }

    all = await response.json();
    if (!Array.isArray(all)) {
      forgetGuildLists(userId);
      return { guilds: [], reauthorise: false };
    }
    rememberGuildList(key, all, Date.now());
  }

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
      _count: { select: { products: true, roleSubscriptionProducts: true } },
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
          productCount: (record?._count.products ?? 0) + (record?._count.roleSubscriptionProducts ?? 0),
        };
      })
      .sort((a, b) => Number(b.botAdded) - Number(a.botAdded) || a.name.localeCompare(b.name)),
  };
}
