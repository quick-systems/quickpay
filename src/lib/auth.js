import DiscordProvider from "next-auth/providers/discord";
import { PrismaAdapter } from "@next-auth/prisma-adapter";

import { prisma } from "@/lib/prisma";
import { uniqueDiscordUsername } from "@/lib/discord-username";

function discordAvatarUrl(profile) {
  if (!profile) return null;

  if (typeof profile.image_url === "string") return profile.image_url;
  if (typeof profile.image === "string" && profile.image.startsWith("http")) return profile.image;

  if (!profile.id) return null;

  if (profile.avatar) {
    const extension = profile.avatar.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.${extension}`;
  }

  const index = (BigInt(profile.id) >> 22n) % 6n;
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

// NextAuth hands events.signIn the mapped profile, not Discord's, so the mapping carries everything quickpay keeps from
// it: the display name, the avatar and the unique username (null for a legacy name#1234 account).
export function discordProfile(profile) {
  return {
    id: profile.id,
    name: profile.global_name || profile.username,
    email: profile.email,
    image: discordAvatarUrl(profile),
    discordUsername: uniqueDiscordUsername(profile),
  };
}

export const accountClosed = (user) => Boolean(user?.deletedAt || user?.deletionRequestedAt);

export const normaliseEmail = (email) => (typeof email === "string" ? email.trim().toLowerCase() : "");

async function usersByEmail(email) {
  const normalised = normaliseEmail(email);
  if (!normalised) return [];
  const rows = await prisma.$queryRaw`
    SELECT "id" FROM "quicksystems"."users" WHERE lower(btrim("email")) = ${normalised} LIMIT 2`;
  return Array.isArray(rows) ? rows : [];
}

const DISCORD_AVATAR = /^https:\/\/cdn\.discordapp\.com\/avatars\/(\d{5,25})\//;

export function boundDiscordId(image) {
  const match = typeof image === "string" ? DISCORD_AVATAR.exec(image) : null;
  return match ? match[1] : null;
}

async function pristineUser(userId, providerAccountId) {
  if (!userId) return false;
  const user = await prisma.user.findUnique({
    where: { id: String(userId) },
    select: {
      image: true,
      deletedAt: true,
      deletionRequestedAt: true,
      accounts: { select: { id: true }, take: 1 },
      credentials: { select: { id: true }, take: 1 },
      sessions: { where: { expires: { gt: new Date() } }, select: { id: true }, take: 1 },
    },
  });
  if (!user || accountClosed(user)) return false;
  if (user.accounts.length || user.credentials.length || user.sessions.length) return false;
  const bound = boundDiscordId(user.image);
  return !bound || bound === String(providerAccountId ?? "");
}

export async function discordLinkAllowed(account, profile) {
  if (account?.provider !== "discord" || !account.providerAccountId) return false;

  const linked = await prisma.account.findUnique({
    where: {
      provider_providerAccountId: { provider: "discord", providerAccountId: String(account.providerAccountId) },
    },
    select: { id: true, user: { select: { deletedAt: true, deletionRequestedAt: true } } },
  });
  if (linked) return !accountClosed(linked.user);
  if (profile?.verified !== true || !normaliseEmail(profile.email)) return false;

  const matches = await usersByEmail(profile.email);
  if (matches.length === 0) return true;
  if (matches.length > 1) return false;
  return pristineUser(matches[0].id, account.providerAccountId);
}

export function openAccountsOnly(adapter) {
  return {
    ...adapter,
    async getSessionAndUser(sessionToken) {
      const result = await adapter.getSessionAndUser(sessionToken);
      if (!result || accountClosed(result.user)) return null;
      return result;
    },
    async getUserByEmail(email) {
      const matches = await usersByEmail(email);
      if (matches.length !== 1) return null;
      return adapter.getUser(matches[0].id);
    },
    async linkAccount(account) {
      if (!(await pristineUser(account?.userId, account?.providerAccountId))) {
        throw new Error("This account cannot be linked to another sign-in.");
      }
      return adapter.linkAccount(account);
    },
  };
}

export const authOptions = {
  adapter: openAccountsOnly(PrismaAdapter(prisma)),
  secret: process.env.NEXTAUTH_SECRET,
  session: {
    strategy: "database",
    maxAge: 30 * 24 * 60 * 60,
  },
  providers: [
    DiscordProvider({
      clientId: process.env.DISCORD_CLIENT_ID,
      clientSecret: process.env.DISCORD_CLIENT_SECRET,
      issuer: "https://discord.com",
      allowDangerousEmailAccountLinking: true,
      profile: discordProfile,
      authorization: {
        params: {
          scope: "identify email guilds guilds.members.read",
          prompt: "consent",
          access_type: "offline",
        },
      },
    }),
  ],
  pages: {
    signIn: "/auth",
    signOut: "/",
  },
  events: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== "discord" || !user?.id) return;

      await prisma.account.updateMany({
        where: { userId: user.id, provider: "discord" },
        data: {
          access_token: account.access_token,
          refresh_token: account.refresh_token ?? undefined,
          expires_at: account.expires_at,
          scope: account.scope,
          token_type: account.token_type,
        },
      });

      const image = discordAvatarUrl(profile);
      const name = profile?.name || user.name;
      // Invitations can be limited to a Discord username, so the account keeps its current one. A username moves
      // to whoever holds it now on Discord; a legacy name#1234 account has none that is unique.
      const mapped = profile && "discordUsername" in profile;
      const discordUsername = mapped ? profile.discordUsername : uniqueDiscordUsername(profile);
      const legacyUsername = mapped ? !discordUsername : typeof profile?.username === "string" && !discordUsername;

      if (discordUsername) {
        await prisma.user
          .updateMany({ where: { discordUsername, id: { not: user.id } }, data: { discordUsername: null } })
          .catch((e) => console.error("clearing a stale Discord username failed:", e));
      }

      if (image || name || discordUsername || legacyUsername) {
        await prisma.user.update({
          where: { id: user.id },
          data: {
            image: image ?? undefined,
            name: name ?? undefined,
            discordUsername: discordUsername ?? (legacyUsername ? null : undefined),
          },
        });
      }
    },
  },
  callbacks: {
    async signIn({ account, profile }) {
      if (!profile?.email) return false;
      return discordLinkAllowed(account, profile);
    },
    async session({ session, user }) {
      if (session.user) {
        session.user.id = user.id;
        session.user.accountType = user.accountType;
        session.user.stripeAccountId = user.stripeAccountId ?? null;
      }
      return session;
    },
  },
};
