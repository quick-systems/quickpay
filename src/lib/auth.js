import DiscordProvider from "next-auth/providers/discord";
import { PrismaAdapter } from "@next-auth/prisma-adapter";

import { prisma } from "@/lib/prisma";

/**
 * Builds the CDN url for a Discord profile.
 *
 * Animated avatars have an "a_" prefix and are only served as .gif, so storing
 * them as .png gives a 404 - which is what the legacy data did.
 */
function discordAvatarUrl(profile) {
  if (!profile) return null;

  // The provider's profile() already resolves this and picks .gif for animated
  // avatars, so prefer it over rebuilding. Depending on where in the flow the
  // profile comes from it is exposed as image_url or image.
  if (typeof profile.image_url === "string") return profile.image_url;
  if (typeof profile.image === "string" && profile.image.startsWith("http")) return profile.image;

  if (!profile.id) return null;

  if (profile.avatar) {
    const extension = profile.avatar.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.${extension}`;
  }

  // Only fall back to a default when Discord really reports no avatar.
  const index = (BigInt(profile.id) >> 22n) % 6n;
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

/**
 * Sessions live in the database rather than in a JWT, so signing a user out or
 * deleting their account takes effect immediately instead of waiting for a
 * token to expire.
 */
export const authOptions = {
  adapter: PrismaAdapter(prisma),
  secret: process.env.NEXTAUTH_SECRET,
  session: {
    strategy: "database",
    maxAge: 30 * 24 * 60 * 60,
  },
  providers: [
    DiscordProvider({
      clientId: process.env.DISCORD_CLIENT_ID,
      clientSecret: process.env.DISCORD_CLIENT_SECRET,
      authorization: {
        params: {
          scope: "identify email guilds guilds.members.read",
          // Not "none": that makes Discord silently reuse an older
          // authorization, so newly added scopes are never actually granted and
          // the guild list comes back 401.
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
    /**
     * Persist the tokens from every sign-in.
     *
     * The adapter only writes an Account row the first time a provider is
     * linked. On later sign-ins NextAuth receives fresh tokens and discards
     * them, so a stored token keeps its original scopes forever - which is why
     * adding the guilds scope had no effect until the row was rewritten here.
     */
    async signIn({ user, account, profile }) {
      if (account?.provider !== "discord" || !user?.id) return;

      await prisma.account.updateMany({
        where: { userId: user.id, provider: "discord" },
        data: {
          access_token: account.access_token,
          // Discord omits this when it has not rotated; keep the stored one.
          refresh_token: account.refresh_token ?? undefined,
          expires_at: account.expires_at,
          scope: account.scope,
          token_type: account.token_type,
        },
      });

      // The adapter only writes name and avatar when the row is created, so
      // imported users kept a stale avatar hash that Discord no longer serves.
      const image = discordAvatarUrl(profile);
      const name = profile?.global_name || profile?.username || user.name;

      if (image || name) {
        await prisma.user.update({
          where: { id: user.id },
          data: { image: image ?? undefined, name: name ?? undefined },
        });
      }
    },
  },
  callbacks: {
    async session({ session, user }) {
      // Database sessions hand us the user row directly, so the extra fields the
      // dashboard needs can be attached without another query.
      if (session.user) {
        session.user.id = user.id;
        session.user.accountType = user.accountType;
        session.user.stripeAccountId = user.stripeAccountId ?? null;
      }
      return session;
    },
  },
};
