-- Website subscriptions: a checkout button can bill every month or year, on the seller's connected account.
-- Existing buttons stay one-time (interval NULL) with no trial and the default three-day grace period.
ALTER TABLE "quicksystems"."checkout_buttons"
  ADD COLUMN IF NOT EXISTS "interval" TEXT,
  ADD COLUMN IF NOT EXISTS "trialDays" INTEGER,
  ADD COLUMN IF NOT EXISTS "graceDays" INTEGER NOT NULL DEFAULT 3;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'checkout_buttons_recurring_check'
      AND conrelid = '"quicksystems"."checkout_buttons"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."checkout_buttons"
      ADD CONSTRAINT "checkout_buttons_recurring_check" CHECK (
        ("interval" IS NULL OR "interval" IN ('month', 'year'))
        AND ("trialDays" IS NULL OR "trialDays" BETWEEN 0 AND 30)
        AND "graceDays" BETWEEN 0 AND 30
      );
  END IF;
END $$;

-- One buyer's Stripe subscription to a website product, mirrored from the seller's connected account.
CREATE TABLE IF NOT EXISTS "quicksystems"."website_subscriptions" (
  "id"                   TEXT NOT NULL DEFAULT ('wsub_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "sellerId"             TEXT NOT NULL,
  "websiteId"            TEXT NOT NULL,
  "buttonId"             TEXT,
  "stripeAccountId"      TEXT NOT NULL,
  "stripeSubscriptionId" TEXT NOT NULL,
  "stripeCustomerId"     TEXT,
  "customerEmail"        TEXT,
  "productName"          TEXT NOT NULL,
  "interval"             TEXT NOT NULL,
  "amount"               DECIMAL(12,2) NOT NULL,
  "currency"             "quicksystems"."Currency" NOT NULL DEFAULT 'PLN',
  "status"               TEXT NOT NULL,
  "trialEnd"             TIMESTAMP(3),
  "cancelAtPeriodEnd"    BOOLEAN NOT NULL DEFAULT false,
  "currentPeriodEnd"     TIMESTAMP(3),
  "accessUntil"          TIMESTAMP(3),
  "accessEndedAt"        TIMESTAMP(3),
  "canceledAt"           TIMESTAMP(3),
  "endedAt"              TIMESTAMP(3),
  "createdAt"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "website_subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "website_subscriptions_buttonId_fkey" FOREIGN KEY ("buttonId")
    REFERENCES "quicksystems"."checkout_buttons"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "website_subscriptions_interval_check" CHECK ("interval" IN ('month', 'year'))
);
CREATE UNIQUE INDEX IF NOT EXISTS "website_subscriptions_stripeSubscriptionId_key"
  ON "quicksystems"."website_subscriptions"("stripeSubscriptionId");
CREATE INDEX IF NOT EXISTS "website_subscriptions_websiteId_createdAt_idx"
  ON "quicksystems"."website_subscriptions"("websiteId", "createdAt");
CREATE INDEX IF NOT EXISTS "website_subscriptions_sellerId_idx"
  ON "quicksystems"."website_subscriptions"("sellerId");
CREATE INDEX IF NOT EXISTS "website_subscriptions_buttonId_idx"
  ON "quicksystems"."website_subscriptions"("buttonId");
CREATE INDEX IF NOT EXISTS "website_subscriptions_accessUntil_idx"
  ON "quicksystems"."website_subscriptions"("accessUntil");

-- Every paid invoice of a website subscription is one sale, so refunds, disputes and exports work as for one-time sales.
ALTER TABLE "quicksystems"."sales" ADD COLUMN IF NOT EXISTS "websiteSubscriptionId" TEXT;
CREATE INDEX IF NOT EXISTS "sales_websiteSubscriptionId_idx" ON "quicksystems"."sales"("websiteSubscriptionId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sales_websiteSubscriptionId_fkey'
      AND conrelid = '"quicksystems"."sales"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."sales"
      ADD CONSTRAINT "sales_websiteSubscriptionId_fkey"
      FOREIGN KEY ("websiteSubscriptionId") REFERENCES "quicksystems"."website_subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
