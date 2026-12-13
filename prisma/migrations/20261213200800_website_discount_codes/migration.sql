-- Discount codes for website buttons and product pages, next to the Discord ones.
ALTER TABLE "quicksystems"."discount_codes" ALTER COLUMN "guildId" DROP NOT NULL;
ALTER TABLE "quicksystems"."discount_codes" ADD COLUMN IF NOT EXISTS "websiteId" TEXT;
ALTER TABLE "quicksystems"."discount_codes" ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'percent';
ALTER TABLE "quicksystems"."discount_codes" ADD COLUMN IF NOT EXISTS "amountOff" DECIMAL(12,2);
ALTER TABLE "quicksystems"."discount_codes" ADD COLUMN IF NOT EXISTS "currency" "quicksystems"."Currency";
ALTER TABLE "quicksystems"."discount_codes" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
ALTER TABLE "quicksystems"."discount_codes" ADD COLUMN IF NOT EXISTS "productIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'discount_codes_websiteId_fkey' AND conrelid = '"quicksystems"."discount_codes"'::regclass) THEN
    ALTER TABLE "quicksystems"."discount_codes" ADD CONSTRAINT "discount_codes_websiteId_fkey"
      FOREIGN KEY ("websiteId") REFERENCES "quicksystems"."websites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'discount_codes_owner_check' AND conrelid = '"quicksystems"."discount_codes"'::regclass) THEN
    ALTER TABLE "quicksystems"."discount_codes" ADD CONSTRAINT "discount_codes_owner_check" CHECK (num_nonnulls("guildId", "websiteId") = 1);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'discount_codes_kind_check' AND conrelid = '"quicksystems"."discount_codes"'::regclass) THEN
    ALTER TABLE "quicksystems"."discount_codes" ADD CONSTRAINT "discount_codes_kind_check" CHECK (
      ("kind" = 'percent' AND "amountOff" IS NULL)
      OR ("kind" = 'amount' AND "amountOff" > 0 AND "currency" IS NOT NULL)
    );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "discount_codes_websiteId_code_key" ON "quicksystems"."discount_codes"("websiteId", "code");

CREATE TABLE IF NOT EXISTS "quicksystems"."discount_redemptions" (
  "id" TEXT NOT NULL DEFAULT ('dred_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "discountCodeId" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'held',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "saleId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "discount_redemptions_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'discount_redemptions_discountCodeId_fkey' AND conrelid = '"quicksystems"."discount_redemptions"'::regclass) THEN
    ALTER TABLE "quicksystems"."discount_redemptions" ADD CONSTRAINT "discount_redemptions_discountCodeId_fkey"
      FOREIGN KEY ("discountCodeId") REFERENCES "quicksystems"."discount_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'discount_redemptions_status_check' AND conrelid = '"quicksystems"."discount_redemptions"'::regclass) THEN
    ALTER TABLE "quicksystems"."discount_redemptions" ADD CONSTRAINT "discount_redemptions_status_check" CHECK ("status" IN ('held', 'used', 'released'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "discount_redemptions_sessionId_key" ON "quicksystems"."discount_redemptions"("sessionId");
CREATE INDEX IF NOT EXISTS "discount_redemptions_discountCodeId_status_idx" ON "quicksystems"."discount_redemptions"("discountCodeId", "status");

ALTER TABLE "quicksystems"."sales" ADD COLUMN IF NOT EXISTS "discountCodeId" TEXT;
ALTER TABLE "quicksystems"."sales" ADD COLUMN IF NOT EXISTS "discountCode" TEXT;
ALTER TABLE "quicksystems"."sales" ADD COLUMN IF NOT EXISTS "discountAmount" DECIMAL(12,2);
