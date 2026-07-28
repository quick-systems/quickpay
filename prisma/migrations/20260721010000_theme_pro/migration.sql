-- Themes gain a pro tier and an author, so the best-looking ones can be gated
-- and community submissions can be credited.
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "proOnly" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "author" TEXT;
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "source" TEXT;
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "syncedAt" TIMESTAMP(3);
