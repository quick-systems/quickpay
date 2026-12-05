ALTER TABLE "quicksystems"."shops"
  ADD COLUMN IF NOT EXISTS "motd" JSONB;
