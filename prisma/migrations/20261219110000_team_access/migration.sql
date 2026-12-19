-- Team access: people a seller lets into their quickpay dashboard, with a role each.
-- The seller (the account itself) stays the owner; members never gain billing, Stripe or
-- account controls. Invitations are single-use links stored as a SHA-256 hash of the token.
CREATE TABLE IF NOT EXISTS "quicksystems"."team_members" (
  "id" TEXT NOT NULL DEFAULT ('tm_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "sellerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "invitedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "team_members_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "quicksystems"."team_invites" (
  "id" TEXT NOT NULL DEFAULT ('tinv_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "sellerId" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "discordUsername" TEXT,
  "createdById" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "acceptedById" TEXT,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "team_invites_pkey" PRIMARY KEY ("id")
);

-- Who did what to the team, and sensitive actions members took, for the owner to review.
CREATE TABLE IF NOT EXISTS "quicksystems"."team_events" (
  "id" TEXT NOT NULL DEFAULT ('tev_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "sellerId" TEXT NOT NULL,
  "actorId" TEXT,
  "action" TEXT NOT NULL,
  "targetUserId" TEXT,
  "detail" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "team_events_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_members_sellerId_fkey' AND conrelid = '"quicksystems"."team_members"'::regclass) THEN
    ALTER TABLE "quicksystems"."team_members" ADD CONSTRAINT "team_members_sellerId_fkey"
      FOREIGN KEY ("sellerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_members_userId_fkey' AND conrelid = '"quicksystems"."team_members"'::regclass) THEN
    ALTER TABLE "quicksystems"."team_members" ADD CONSTRAINT "team_members_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_members_invitedById_fkey' AND conrelid = '"quicksystems"."team_members"'::regclass) THEN
    ALTER TABLE "quicksystems"."team_members" ADD CONSTRAINT "team_members_invitedById_fkey"
      FOREIGN KEY ("invitedById") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_members_role_check' AND conrelid = '"quicksystems"."team_members"'::regclass) THEN
    ALTER TABLE "quicksystems"."team_members" ADD CONSTRAINT "team_members_role_check" CHECK ("role" IN ('admin', 'developer', 'support', 'viewer'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_members_not_self_check' AND conrelid = '"quicksystems"."team_members"'::regclass) THEN
    ALTER TABLE "quicksystems"."team_members" ADD CONSTRAINT "team_members_not_self_check" CHECK ("sellerId" <> "userId");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_invites_sellerId_fkey' AND conrelid = '"quicksystems"."team_invites"'::regclass) THEN
    ALTER TABLE "quicksystems"."team_invites" ADD CONSTRAINT "team_invites_sellerId_fkey"
      FOREIGN KEY ("sellerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_invites_createdById_fkey' AND conrelid = '"quicksystems"."team_invites"'::regclass) THEN
    ALTER TABLE "quicksystems"."team_invites" ADD CONSTRAINT "team_invites_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_invites_acceptedById_fkey' AND conrelid = '"quicksystems"."team_invites"'::regclass) THEN
    ALTER TABLE "quicksystems"."team_invites" ADD CONSTRAINT "team_invites_acceptedById_fkey"
      FOREIGN KEY ("acceptedById") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_invites_role_check' AND conrelid = '"quicksystems"."team_invites"'::regclass) THEN
    ALTER TABLE "quicksystems"."team_invites" ADD CONSTRAINT "team_invites_role_check" CHECK ("role" IN ('admin', 'developer', 'support', 'viewer'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_invites_username_length_check' AND conrelid = '"quicksystems"."team_invites"'::regclass) THEN
    ALTER TABLE "quicksystems"."team_invites" ADD CONSTRAINT "team_invites_username_length_check"
      CHECK ("discordUsername" IS NULL OR char_length("discordUsername") BETWEEN 2 AND 32);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_events_sellerId_fkey' AND conrelid = '"quicksystems"."team_events"'::regclass) THEN
    ALTER TABLE "quicksystems"."team_events" ADD CONSTRAINT "team_events_sellerId_fkey"
      FOREIGN KEY ("sellerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_events_actorId_fkey' AND conrelid = '"quicksystems"."team_events"'::regclass) THEN
    ALTER TABLE "quicksystems"."team_events" ADD CONSTRAINT "team_events_actorId_fkey"
      FOREIGN KEY ("actorId") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_events_targetUserId_fkey' AND conrelid = '"quicksystems"."team_events"'::regclass) THEN
    ALTER TABLE "quicksystems"."team_events" ADD CONSTRAINT "team_events_targetUserId_fkey"
      FOREIGN KEY ("targetUserId") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "team_members_sellerId_userId_key" ON "quicksystems"."team_members"("sellerId", "userId");
CREATE INDEX IF NOT EXISTS "team_members_userId_idx" ON "quicksystems"."team_members"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "team_invites_tokenHash_key" ON "quicksystems"."team_invites"("tokenHash");
CREATE INDEX IF NOT EXISTS "team_invites_sellerId_idx" ON "quicksystems"."team_invites"("sellerId");
CREATE INDEX IF NOT EXISTS "team_events_sellerId_createdAt_idx" ON "quicksystems"."team_events"("sellerId", "createdAt");
CREATE INDEX IF NOT EXISTS "team_events_createdAt_idx" ON "quicksystems"."team_events"("createdAt");

-- A deleted account leaves every team, its own team is dissolved and its open invitations stop working.
CREATE OR REPLACE FUNCTION "quicksystems"."team_access_purge_deleted_user"() RETURNS trigger
LANGUAGE plpgsql SET search_path = quicksystems, pg_temp AS $$
BEGIN
  DELETE FROM "team_members" WHERE "sellerId" = NEW."id" OR "userId" = NEW."id";
  DELETE FROM "team_invites" WHERE "sellerId" = NEW."id";
  DELETE FROM "team_events" WHERE "sellerId" = NEW."id";
  -- Invitations addressed to this person by Discord username name them, so they go too.
  IF OLD."discordUsername" IS NOT NULL THEN
    DELETE FROM "team_invites" WHERE lower("discordUsername") = lower(OLD."discordUsername");
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'team_access_purge_deleted_user'
      AND tgrelid = '"quicksystems"."users"'::regclass
  ) THEN
    CREATE TRIGGER "team_access_purge_deleted_user"
      AFTER UPDATE OF "deletedAt" ON "quicksystems"."users"
      FOR EACH ROW
      WHEN (OLD."deletedAt" IS NULL AND NEW."deletedAt" IS NOT NULL)
      EXECUTE FUNCTION "quicksystems"."team_access_purge_deleted_user"();
  END IF;
END $$;
