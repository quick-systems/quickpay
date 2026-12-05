ALTER TABLE "quicksystems"."guild_products"
  ADD COLUMN IF NOT EXISTS "description" TEXT,
  ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "useCodes" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "roleDurationDays" INTEGER,
  ADD COLUMN IF NOT EXISTS "perUserLimit" INTEGER;

CREATE TABLE IF NOT EXISTS "quicksystems"."product_codes" (
  "id"            TEXT NOT NULL DEFAULT ('pcode_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "productId"     TEXT NOT NULL,
  "code"          TEXT NOT NULL,
  "saleId"        TEXT,
  "reservedBy"    TEXT,
  "reservedUntil" TIMESTAMP(3),
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "soldAt"        TIMESTAMP(3),
  CONSTRAINT "product_codes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_codes_productId_fkey" FOREIGN KEY ("productId")
    REFERENCES "quicksystems"."guild_products"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "product_codes_productId_code_key"
  ON "quicksystems"."product_codes"("productId", "code");
CREATE UNIQUE INDEX IF NOT EXISTS "product_codes_saleId_key"
  ON "quicksystems"."product_codes"("saleId");
CREATE INDEX IF NOT EXISTS "product_codes_productId_saleId_idx"
  ON "quicksystems"."product_codes"("productId", "saleId");

ALTER TABLE "quicksystems"."sales"
  ADD COLUMN IF NOT EXISTS "productId" TEXT,
  ADD COLUMN IF NOT EXISTS "deliveryCode" TEXT,
  ADD COLUMN IF NOT EXISTS "roleDurationDays" INTEGER,
  ADD COLUMN IF NOT EXISTS "roleExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "roleRemovedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deliveryError" TEXT,
  ADD COLUMN IF NOT EXISTS "deliveryAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "nextAttemptAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "roleGranted" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "payLinkId" TEXT;

CREATE INDEX IF NOT EXISTS "sales_guildId_discordUserId_idx"
  ON "quicksystems"."sales"("guildId", "discordUserId");
CREATE INDEX IF NOT EXISTS "sales_productId_discordUserId_idx"
  ON "quicksystems"."sales"("productId", "discordUserId");
CREATE INDEX IF NOT EXISTS "sales_roleExpiresAt_idx"
  ON "quicksystems"."sales"("roleExpiresAt");

ALTER TABLE "quicksystems"."guilds"
  ADD COLUMN IF NOT EXISTS "roles" JSONB,
  ADD COLUMN IF NOT EXISTS "botRolePosition" INTEGER,
  ADD COLUMN IF NOT EXISTS "rolesSyncedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "previousOwnerId" TEXT,
  ADD COLUMN IF NOT EXISTS "ownerChangedAt" TIMESTAMP(3);

ALTER TABLE "quicksystems"."pay_links"
  ADD COLUMN IF NOT EXISTS "codeId" TEXT,
  ADD COLUMN IF NOT EXISTS "productId" TEXT,
  ADD COLUMN IF NOT EXISTS "sellerId" TEXT,
  ADD COLUMN IF NOT EXISTS "discountCodeId" TEXT,
  ADD COLUMN IF NOT EXISTS "discountReleased" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "pay_links_productId_discordUserId_status_idx"
  ON "quicksystems"."pay_links"("productId", "discordUserId", "status");

UPDATE "quicksystems"."sales" s
SET "productId" = p."id"
FROM "quicksystems"."guild_products" p
WHERE s."productId" IS NULL
  AND s."source" = 'GUILD'
  AND s."guildId" = p."guildId"
  AND s."itemName" = p."name"
  AND NOT EXISTS (
    SELECT 1 FROM "quicksystems"."guild_products" q
    WHERE q."guildId" = p."guildId" AND q."name" = p."name" AND q."id" <> p."id"
  );
