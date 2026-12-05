CREATE TABLE IF NOT EXISTS "quicksystems"."guild_payout_events" (
  "id" TEXT NOT NULL DEFAULT ('gpev_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "guildId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "actorId" TEXT,
  "fromUserId" TEXT,
  "toUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "guild_payout_events_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'guild_payout_events_action_check'
      AND conrelid = '"quicksystems"."guild_payout_events"'::regclass
      AND pg_get_constraintdef(oid) NOT LIKE '%''release''%'
  ) THEN
    ALTER TABLE "quicksystems"."guild_payout_events"
      DROP CONSTRAINT "guild_payout_events_action_check";
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'guild_payout_events_action_check'
      AND conrelid = '"quicksystems"."guild_payout_events"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."guild_payout_events"
      ADD CONSTRAINT "guild_payout_events_action_check"
      CHECK ("action" IN ('claim', 'offer', 'cancel', 'accept', 'decline', 'expire', 'release'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "guild_payout_events_guildId_createdAt_idx" ON "quicksystems"."guild_payout_events"("guildId", "createdAt");
CREATE INDEX IF NOT EXISTS "guild_payout_events_actorId_idx" ON "quicksystems"."guild_payout_events"("actorId");

CREATE TABLE IF NOT EXISTS "quicksystems"."user_notices" (
  "id" TEXT NOT NULL DEFAULT ('ntc_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "discordUserId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentAt" TIMESTAMP(3),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3),
  CONSTRAINT "user_notices_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "user_notices_sentAt_nextAttemptAt_idx" ON "quicksystems"."user_notices"("sentAt", "nextAttemptAt");
CREATE INDEX IF NOT EXISTS "user_notices_discordUserId_idx" ON "quicksystems"."user_notices"("discordUserId");
