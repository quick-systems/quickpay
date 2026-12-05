ALTER TABLE "quicksystems"."shop_invites"
  ADD COLUMN IF NOT EXISTS "discordUserId" TEXT;

CREATE INDEX IF NOT EXISTS "shop_invites_discordUserId_idx"
  ON "quicksystems"."shop_invites"("discordUserId");
