-- Shop teams: let a shop owner hand day-to-day management to other accounts.
--
-- Until now a shop had exactly one person who could touch it, its owner, and
-- the only way to share one was to share the login. These two tables make a
-- second route: an owner invites someone, and once accepted that account
-- manages the shop as if it were theirs. It still is not - the shop, its Stripe
-- payouts and its deletion stay with the owner - so membership grants shop
-- management and nothing about the account behind it.

-- Discord's @username, which is unique and stable, unlike the display name we
-- already keep in users.name. An invite has to name a person before that person
-- has an account, so it needs a handle that cannot silently point at somebody
-- else by the time it is accepted.
--
-- Nullable with no backfill: it is filled from the OAuth profile on each user's
-- next sign-in, and an invite by Discord name simply does not resolve until
-- then. Email invites work regardless, which is why both exist.
ALTER TABLE "quicksystems"."users"
  ADD COLUMN IF NOT EXISTS "discordUsername" TEXT;

CREATE INDEX IF NOT EXISTS "users_discordUsername_idx"
  ON "quicksystems"."users"("discordUsername");

-- Accepted access. One row per (shop, person); there are no roles, because a
-- member manages the whole shop or is not on the team at all.
CREATE TABLE IF NOT EXISTS "quicksystems"."shop_members" (
  "id" TEXT PRIMARY KEY DEFAULT ('member_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "shopId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "invitedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(),
  CONSTRAINT "shop_members_shopId_fkey" FOREIGN KEY ("shopId")
    REFERENCES "quicksystems"."shops"("id") ON DELETE CASCADE,
  CONSTRAINT "shop_members_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE,
  CONSTRAINT "shop_members_invitedById_fkey" FOREIGN KEY ("invitedById")
    REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL
);

-- Accepting an invite twice, or being invited by two people at once, must not
-- produce two memberships: the pair is the identity of the row.
CREATE UNIQUE INDEX IF NOT EXISTS "shop_members_shopId_userId_key"
  ON "quicksystems"."shop_members"("shopId", "userId");
CREATE INDEX IF NOT EXISTS "shop_members_userId_idx"
  ON "quicksystems"."shop_members"("userId");

-- Pending invitations. Exactly one of email / discordUsername identifies who
-- was invited, and the token is the whole of the invite link's authority, so it
-- is random, single use and expires.
CREATE TABLE IF NOT EXISTS "quicksystems"."shop_invites" (
  "id" TEXT PRIMARY KEY DEFAULT ('inv_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "shopId" TEXT NOT NULL,
  "email" TEXT,
  "discordUsername" TEXT,
  "token" TEXT NOT NULL,
  "invitedById" TEXT,
  "acceptedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(),
  CONSTRAINT "shop_invites_shopId_fkey" FOREIGN KEY ("shopId")
    REFERENCES "quicksystems"."shops"("id") ON DELETE CASCADE,
  CONSTRAINT "shop_invites_invitedById_fkey" FOREIGN KEY ("invitedById")
    REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "shop_invites_token_key"
  ON "quicksystems"."shop_invites"("token");
CREATE INDEX IF NOT EXISTS "shop_invites_shopId_idx"
  ON "quicksystems"."shop_invites"("shopId");
-- Accepting looks the invite up by who the signed-in account is, not by shop.
CREATE INDEX IF NOT EXISTS "shop_invites_email_idx"
  ON "quicksystems"."shop_invites"("email");
CREATE INDEX IF NOT EXISTS "shop_invites_discordUsername_idx"
  ON "quicksystems"."shop_invites"("discordUsername");
