ALTER TABLE "quicksystems"."guilds"
  ADD COLUMN IF NOT EXISTS "pendingOwnerId" TEXT,
  ADD COLUMN IF NOT EXISTS "pendingOwnerAt" TIMESTAMP(3);
