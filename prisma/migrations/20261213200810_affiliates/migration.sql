-- Sellers' affiliates and the sales attributed to them. quickpay only tracks commission;
-- sellers pay it themselves, since direct charges leave the money on their own Stripe account.
ALTER TABLE "quicksystems"."users" ADD COLUMN IF NOT EXISTS "affiliateCookieDays" INTEGER NOT NULL DEFAULT 30;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_affiliate_cookie_days_check' AND conrelid = '"quicksystems"."users"'::regclass) THEN
    ALTER TABLE "quicksystems"."users" ADD CONSTRAINT "users_affiliate_cookie_days_check" CHECK ("affiliateCookieDays" BETWEEN 1 AND 365);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "quicksystems"."affiliates" (
  "id" TEXT NOT NULL DEFAULT ('aff_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "sellerId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT,
  "userId" TEXT,
  "code" TEXT NOT NULL,
  "commissionPercent" DECIMAL(5,2) NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "affiliates_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliates_sellerId_fkey' AND conrelid = '"quicksystems"."affiliates"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliates" ADD CONSTRAINT "affiliates_sellerId_fkey"
      FOREIGN KEY ("sellerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliates_userId_fkey' AND conrelid = '"quicksystems"."affiliates"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliates" ADD CONSTRAINT "affiliates_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliates_commission_check' AND conrelid = '"quicksystems"."affiliates"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliates" ADD CONSTRAINT "affiliates_commission_check" CHECK ("commissionPercent" > 0 AND "commissionPercent" <= 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliates_name_length_check' AND conrelid = '"quicksystems"."affiliates"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliates" ADD CONSTRAINT "affiliates_name_length_check" CHECK (char_length("name") BETWEEN 1 AND 60);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "affiliates_sellerId_code_key" ON "quicksystems"."affiliates"("sellerId", "code");
CREATE INDEX IF NOT EXISTS "affiliates_userId_idx" ON "quicksystems"."affiliates"("userId");
CREATE INDEX IF NOT EXISTS "affiliates_email_idx" ON "quicksystems"."affiliates"("email");

CREATE TABLE IF NOT EXISTS "quicksystems"."affiliate_referrals" (
  "id" TEXT NOT NULL DEFAULT ('aref_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "affiliateId" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "saleId" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "commissionPercent" DECIMAL(5,2) NOT NULL,
  "currency" "quicksystems"."Currency" NOT NULL,
  "amountMinor" INTEGER NOT NULL,
  "refundedMinor" INTEGER NOT NULL DEFAULT 0,
  "reversed" BOOLEAN NOT NULL DEFAULT false,
  "paidMinor" INTEGER,
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "affiliate_referrals_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliate_referrals_affiliateId_fkey' AND conrelid = '"quicksystems"."affiliate_referrals"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliate_referrals" ADD CONSTRAINT "affiliate_referrals_affiliateId_fkey"
      FOREIGN KEY ("affiliateId") REFERENCES "quicksystems"."affiliates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliate_referrals_saleId_fkey' AND conrelid = '"quicksystems"."affiliate_referrals"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliate_referrals" ADD CONSTRAINT "affiliate_referrals_saleId_fkey"
      FOREIGN KEY ("saleId") REFERENCES "quicksystems"."sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliate_referrals_source_check' AND conrelid = '"quicksystems"."affiliate_referrals"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliate_referrals" ADD CONSTRAINT "affiliate_referrals_source_check" CHECK ("source" IN ('link', 'code'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliate_referrals_amounts_check' AND conrelid = '"quicksystems"."affiliate_referrals"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliate_referrals" ADD CONSTRAINT "affiliate_referrals_amounts_check" CHECK ("amountMinor" >= 0 AND "refundedMinor" >= 0 AND ("paidMinor" IS NULL OR "paidMinor" >= 0));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "affiliate_referrals_saleId_key" ON "quicksystems"."affiliate_referrals"("saleId");
CREATE INDEX IF NOT EXISTS "affiliate_referrals_affiliateId_createdAt_idx" ON "quicksystems"."affiliate_referrals"("affiliateId", "createdAt");
CREATE INDEX IF NOT EXISTS "affiliate_referrals_sellerId_createdAt_idx" ON "quicksystems"."affiliate_referrals"("sellerId", "createdAt");

CREATE TABLE IF NOT EXISTS "quicksystems"."affiliate_payouts" (
  "id" TEXT NOT NULL DEFAULT ('apay_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "affiliateId" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "currency" "quicksystems"."Currency" NOT NULL,
  "amountMinor" INTEGER NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "affiliate_payouts_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliate_payouts_affiliateId_fkey' AND conrelid = '"quicksystems"."affiliate_payouts"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliate_payouts" ADD CONSTRAINT "affiliate_payouts_affiliateId_fkey"
      FOREIGN KEY ("affiliateId") REFERENCES "quicksystems"."affiliates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliate_payouts_amount_check' AND conrelid = '"quicksystems"."affiliate_payouts"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliate_payouts" ADD CONSTRAINT "affiliate_payouts_amount_check" CHECK ("amountMinor" > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'affiliate_payouts_note_length_check' AND conrelid = '"quicksystems"."affiliate_payouts"'::regclass) THEN
    ALTER TABLE "quicksystems"."affiliate_payouts" ADD CONSTRAINT "affiliate_payouts_note_length_check" CHECK ("note" IS NULL OR char_length("note") <= 200);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "affiliate_payouts_affiliateId_createdAt_idx" ON "quicksystems"."affiliate_payouts"("affiliateId", "createdAt");
