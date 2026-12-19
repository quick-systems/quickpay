-- Visits that arrived with an affiliate's referral link, counted once per visitor and day.
-- Only a daily count is kept: no IP address, cookie or visitor identifier is stored here.
CREATE TABLE IF NOT EXISTS "quicksystems"."affiliate_visits" (
  "affiliateId" TEXT NOT NULL,
  "day" DATE NOT NULL,
  "sellerId" TEXT NOT NULL,
  "visits" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "affiliate_visits_pkey" PRIMARY KEY ("affiliateId", "day")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliate_visits_affiliateId_fkey' AND conrelid = '"quicksystems"."affiliate_visits"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliate_visits" ADD CONSTRAINT "affiliate_visits_affiliateId_fkey"
      FOREIGN KEY ("affiliateId") REFERENCES "quicksystems"."affiliates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliate_visits_sellerId_fkey' AND conrelid = '"quicksystems"."affiliate_visits"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliate_visits" ADD CONSTRAINT "affiliate_visits_sellerId_fkey"
      FOREIGN KEY ("sellerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliate_visits_count_check' AND conrelid = '"quicksystems"."affiliate_visits"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliate_visits" ADD CONSTRAINT "affiliate_visits_count_check" CHECK ("visits" >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "affiliate_visits_sellerId_day_idx" ON "quicksystems"."affiliate_visits"("sellerId", "day");
