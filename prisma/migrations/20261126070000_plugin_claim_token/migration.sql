ALTER TABLE "quicksystems"."orders"
  ADD COLUMN IF NOT EXISTS "claimToken" TEXT;
