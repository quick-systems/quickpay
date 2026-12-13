-- Pay what you want products, supporter messages, fundraising goals and stream overlays.
ALTER TABLE "quicksystems"."checkout_buttons" ADD COLUMN IF NOT EXISTS "tipSettings" JSONB;
ALTER TABLE "quicksystems"."guild_products" ADD COLUMN IF NOT EXISTS "tipSettings" JSONB;
ALTER TABLE "quicksystems"."sales" ADD COLUMN IF NOT EXISTS "refundedAmount" DECIMAL(12,2);

CREATE TABLE IF NOT EXISTS "quicksystems"."tips" (
  "id" TEXT NOT NULL DEFAULT ('tip_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "sellerId" TEXT NOT NULL,
  "saleId" TEXT NOT NULL,
  "name" TEXT,
  "message" TEXT,
  "hidden" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tips_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tips_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "tips_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "quicksystems"."sales"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "tips_name_length_check" CHECK ("name" IS NULL OR char_length("name") <= 40),
  CONSTRAINT "tips_message_length_check" CHECK ("message" IS NULL OR char_length("message") <= 300)
);

CREATE UNIQUE INDEX IF NOT EXISTS "tips_saleId_key" ON "quicksystems"."tips"("saleId");
CREATE INDEX IF NOT EXISTS "tips_sellerId_createdAt_idx" ON "quicksystems"."tips"("sellerId", "createdAt");

CREATE TABLE IF NOT EXISTS "quicksystems"."goals" (
  "id" TEXT NOT NULL DEFAULT ('goal_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "ownerId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "targetAmount" DECIMAL(12,2) NOT NULL,
  "currency" "quicksystems"."Currency" NOT NULL,
  "deadline" TIMESTAMP(3),
  "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "buttonIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "guildProductIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "overlayToken" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "goals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "goals_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "goals_title_length_check" CHECK (char_length("title") BETWEEN 1 AND 80),
  CONSTRAINT "goals_target_check" CHECK ("targetAmount" > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS "goals_overlayToken_key" ON "quicksystems"."goals"("overlayToken");
CREATE INDEX IF NOT EXISTS "goals_ownerId_idx" ON "quicksystems"."goals"("ownerId");

CREATE TABLE IF NOT EXISTS "quicksystems"."tip_settings" (
  "userId" TEXT NOT NULL,
  "alertToken" TEXT NOT NULL,
  "announceWebhookUrl" TEXT,
  "testAlertAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tip_settings_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "tip_settings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "tip_settings_alertToken_key" ON "quicksystems"."tip_settings"("alertToken");
