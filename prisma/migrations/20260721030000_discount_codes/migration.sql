-- Guild-scoped percentage discount codes for checkout, plus refund tracking on
-- sales. Mirrors the old PHP `codes` table (shop_id, value, discount).
CREATE TABLE IF NOT EXISTS "quicksystems"."discount_codes" (
  "id" TEXT PRIMARY KEY DEFAULT ('code_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "guildId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "percentOff" INTEGER NOT NULL,
  "maxUses" INTEGER,
  "usedCount" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(),
  CONSTRAINT "discount_codes_guildId_fkey" FOREIGN KEY ("guildId")
    REFERENCES "quicksystems"."guilds"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "discount_codes_guildId_code_key"
  ON "quicksystems"."discount_codes"("guildId", "code");
CREATE INDEX IF NOT EXISTS "discount_codes_guildId_idx"
  ON "quicksystems"."discount_codes"("guildId");

ALTER TABLE "quicksystems"."sales" ADD COLUMN IF NOT EXISTS "refundedAt" TIMESTAMP(3);
