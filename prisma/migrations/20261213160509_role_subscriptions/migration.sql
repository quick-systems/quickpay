-- Recurring Discord role subscriptions, billed by Stripe on the seller's connected account.
CREATE TABLE IF NOT EXISTS "quicksystems"."role_subscription_products" (
  "id"           TEXT NOT NULL DEFAULT ('rsp_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "guildId"      TEXT NOT NULL,
  "name"         TEXT NOT NULL,
  "description"  TEXT,
  "monthlyPrice" DECIMAL(12,2) NOT NULL,
  "yearlyPrice"  DECIMAL(12,2),
  "currency"     "quicksystems"."Currency" NOT NULL DEFAULT 'PLN',
  "grantRoleId"  TEXT NOT NULL,
  "graceDays"    INTEGER NOT NULL DEFAULT 3,
  "active"       BOOLEAN NOT NULL DEFAULT true,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "role_subscription_products_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "role_subscription_products_guildId_fkey" FOREIGN KEY ("guildId")
    REFERENCES "quicksystems"."guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "role_subscription_products_price_check" CHECK ("monthlyPrice" > 0 AND ("yearlyPrice" IS NULL OR "yearlyPrice" > 0)),
  CONSTRAINT "role_subscription_products_grace_check" CHECK ("graceDays" BETWEEN 0 AND 30)
);
CREATE INDEX IF NOT EXISTS "role_subscription_products_guildId_idx"
  ON "quicksystems"."role_subscription_products"("guildId");

CREATE TABLE IF NOT EXISTS "quicksystems"."role_subscriptions" (
  "id"                   TEXT NOT NULL DEFAULT ('rsub_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "productId"            TEXT,
  "guildId"              TEXT NOT NULL,
  "sellerId"             TEXT NOT NULL,
  "stripeAccountId"      TEXT NOT NULL,
  "stripeSubscriptionId" TEXT NOT NULL,
  "stripeCustomerId"     TEXT,
  "discordUserId"        TEXT NOT NULL,
  "customerEmail"        TEXT,
  "productName"          TEXT NOT NULL,
  "grantRoleId"          TEXT NOT NULL,
  "interval"             TEXT NOT NULL,
  "amount"               DECIMAL(12,2) NOT NULL,
  "currency"             "quicksystems"."Currency" NOT NULL DEFAULT 'PLN',
  "status"               TEXT NOT NULL,
  "cancelAtPeriodEnd"    BOOLEAN NOT NULL DEFAULT false,
  "currentPeriodEnd"     TIMESTAMP(3),
  "canceledAt"           TIMESTAMP(3),
  "endedAt"              TIMESTAMP(3),
  "payLinkId"            TEXT,
  "createdAt"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "role_subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "role_subscriptions_productId_fkey" FOREIGN KEY ("productId")
    REFERENCES "quicksystems"."role_subscription_products"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "role_subscriptions_interval_check" CHECK ("interval" IN ('month', 'year'))
);
CREATE UNIQUE INDEX IF NOT EXISTS "role_subscriptions_stripeSubscriptionId_key"
  ON "quicksystems"."role_subscriptions"("stripeSubscriptionId");
CREATE INDEX IF NOT EXISTS "role_subscriptions_guildId_discordUserId_idx"
  ON "quicksystems"."role_subscriptions"("guildId", "discordUserId");
CREATE INDEX IF NOT EXISTS "role_subscriptions_stripeAccountId_discordUserId_idx"
  ON "quicksystems"."role_subscriptions"("stripeAccountId", "discordUserId");
CREATE INDEX IF NOT EXISTS "role_subscriptions_sellerId_idx"
  ON "quicksystems"."role_subscriptions"("sellerId");
CREATE INDEX IF NOT EXISTS "role_subscriptions_productId_idx"
  ON "quicksystems"."role_subscriptions"("productId");

-- Every paid subscription invoice is recorded as a sale, so refunds, disputes and role delivery work as for one-time sales.
ALTER TABLE "quicksystems"."sales"
  ADD COLUMN IF NOT EXISTS "roleSubscriptionId" TEXT,
  ADD COLUMN IF NOT EXISTS "invoiceId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "sales_invoiceId_key" ON "quicksystems"."sales"("invoiceId");
CREATE INDEX IF NOT EXISTS "sales_roleSubscriptionId_idx" ON "quicksystems"."sales"("roleSubscriptionId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sales_roleSubscriptionId_fkey'
      AND conrelid = '"quicksystems"."sales"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."sales"
      ADD CONSTRAINT "sales_roleSubscriptionId_fkey"
      FOREIGN KEY ("roleSubscriptionId") REFERENCES "quicksystems"."role_subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
