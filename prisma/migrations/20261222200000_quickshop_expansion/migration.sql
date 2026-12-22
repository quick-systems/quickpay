-- quickshop product expansion (2026-12-22). Additive only: nullable columns, defaulted columns, new tables.
ALTER TABLE "quicksystems"."products" ADD COLUMN IF NOT EXISTS "config" JSONB;
ALTER TABLE "quicksystems"."products" ADD COLUMN IF NOT EXISTS "stock" INTEGER;

ALTER TABLE "quicksystems"."promo_codes" ADD COLUMN IF NOT EXISTS "rules" JSONB;

ALTER TABLE "quicksystems"."orders" ADD COLUMN IF NOT EXISTS "promoCodeId" TEXT;
ALTER TABLE "quicksystems"."orders" ADD COLUMN IF NOT EXISTS "discountAmount" DECIMAL(12,2);
ALTER TABLE "quicksystems"."orders" ADD COLUMN IF NOT EXISTS "deliveryAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "quicksystems"."orders" ADD COLUMN IF NOT EXISTS "lastAttemptAt" TIMESTAMP(3);
ALTER TABLE "quicksystems"."orders" ADD COLUMN IF NOT EXISTS "deliveryError" TEXT;
CREATE INDEX IF NOT EXISTS "orders_promoCodeId_idx" ON "quicksystems"."orders"("promoCodeId");

ALTER TABLE "quicksystems"."shops" ADD COLUMN IF NOT EXISTS "storefront" JSONB;
ALTER TABLE "quicksystems"."shops" ADD COLUMN IF NOT EXISTS "customCss" TEXT;

ALTER TABLE "quicksystems"."shop_members" ADD COLUMN IF NOT EXISTS "role" TEXT;

CREATE TABLE IF NOT EXISTS "quicksystems"."plugin_servers" (
  "shopId" TEXT NOT NULL,
  "server" TEXT NOT NULL,
  "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "players" INTEGER,
  "maxPlayers" INTEGER,
  "platform" TEXT,
  "pluginVersion" TEXT,
  "credentialId" TEXT,
  CONSTRAINT "plugin_servers_pkey" PRIMARY KEY ("shopId", "server"),
  CONSTRAINT "plugin_servers_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "quicksystems"."shops"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "quicksystems"."order_events" (
  "id" TEXT NOT NULL DEFAULT ('oevt_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "orderId" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "server" TEXT,
  "detail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_events_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "quicksystems"."orders"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "order_events_orderId_idx" ON "quicksystems"."order_events"("orderId");
CREATE INDEX IF NOT EXISTS "order_events_shopId_createdAt_idx" ON "quicksystems"."order_events"("shopId", "createdAt");
