-- Developer platform: extra webhook endpoints per website (Network), event subscriptions per endpoint, and API keys
-- for the public REST API with a daily request count per key. Additive only: the website's own webhookUrl and
-- webhookSecret stay its primary endpoint, and every existing delivery belongs to it (endpointId stays null).

CREATE TABLE IF NOT EXISTS "quicksystems"."webhook_endpoints" (
  "id" TEXT NOT NULL DEFAULT ('whe_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "websiteId" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "secret" TEXT NOT NULL,
  "description" TEXT,
  "events" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
  "lastSuccessAt" TIMESTAMP(3),
  "lastFailureAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "webhook_endpoints_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "quicksystems"."webhook_deliveries" ADD COLUMN IF NOT EXISTS "endpointId" TEXT;

CREATE TABLE IF NOT EXISTS "quicksystems"."api_keys" (
  "id" TEXT NOT NULL DEFAULT ('apk_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "sellerId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "prefix" TEXT NOT NULL,
  "keyHash" TEXT NOT NULL,
  "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastUsedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "quicksystems"."api_key_usage" (
  "keyId" TEXT NOT NULL,
  "day" DATE NOT NULL,
  "requests" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "api_key_usage_pkey" PRIMARY KEY ("keyId", "day")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'webhook_endpoints_websiteId_fkey' AND conrelid = '"quicksystems"."webhook_endpoints"'::regclass) THEN
    ALTER TABLE "quicksystems"."webhook_endpoints" ADD CONSTRAINT "webhook_endpoints_websiteId_fkey"
      FOREIGN KEY ("websiteId") REFERENCES "quicksystems"."websites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'webhook_endpoints_consecutiveFailures_check' AND conrelid = '"quicksystems"."webhook_endpoints"'::regclass) THEN
    ALTER TABLE "quicksystems"."webhook_endpoints" ADD CONSTRAINT "webhook_endpoints_consecutiveFailures_check" CHECK ("consecutiveFailures" >= 0);
  END IF;
  -- A removed endpoint takes its deliveries with it, so nothing queued for it can fall back to the primary endpoint.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'webhook_deliveries_endpointId_fkey' AND conrelid = '"quicksystems"."webhook_deliveries"'::regclass) THEN
    ALTER TABLE "quicksystems"."webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_endpointId_fkey"
      FOREIGN KEY ("endpointId") REFERENCES "quicksystems"."webhook_endpoints"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'api_keys_sellerId_fkey' AND conrelid = '"quicksystems"."api_keys"'::regclass) THEN
    ALTER TABLE "quicksystems"."api_keys" ADD CONSTRAINT "api_keys_sellerId_fkey"
      FOREIGN KEY ("sellerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'api_keys_createdById_fkey' AND conrelid = '"quicksystems"."api_keys"'::regclass) THEN
    ALTER TABLE "quicksystems"."api_keys" ADD CONSTRAINT "api_keys_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'api_key_usage_keyId_fkey' AND conrelid = '"quicksystems"."api_key_usage"'::regclass) THEN
    ALTER TABLE "quicksystems"."api_key_usage" ADD CONSTRAINT "api_key_usage_keyId_fkey"
      FOREIGN KEY ("keyId") REFERENCES "quicksystems"."api_keys"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "webhook_endpoints_websiteId_createdAt_idx" ON "quicksystems"."webhook_endpoints"("websiteId", "createdAt");
CREATE INDEX IF NOT EXISTS "webhook_endpoints_sellerId_idx" ON "quicksystems"."webhook_endpoints"("sellerId");
CREATE INDEX IF NOT EXISTS "webhook_deliveries_endpointId_createdAt_idx" ON "quicksystems"."webhook_deliveries"("endpointId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "api_keys_keyHash_key" ON "quicksystems"."api_keys"("keyHash");
CREATE INDEX IF NOT EXISTS "api_keys_sellerId_createdAt_idx" ON "quicksystems"."api_keys"("sellerId", "createdAt");
CREATE INDEX IF NOT EXISTS "api_key_usage_day_idx" ON "quicksystems"."api_key_usage"("day");

-- A deleted account stops sending to its extra endpoints and its API keys stop working at once.
CREATE OR REPLACE FUNCTION "quicksystems"."developer_platform_purge_deleted_owner"() RETURNS trigger
LANGUAGE plpgsql SET search_path = quicksystems, pg_temp AS $$
BEGIN
  DELETE FROM "webhook_endpoints" WHERE "sellerId" = NEW."id";
  DELETE FROM "api_keys" WHERE "sellerId" = NEW."id";
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'developer_platform_purge_deleted_owner'
      AND tgrelid = '"quicksystems"."users"'::regclass
  ) THEN
    CREATE TRIGGER "developer_platform_purge_deleted_owner"
      AFTER UPDATE OF "deletedAt" ON "quicksystems"."users"
      FOR EACH ROW
      WHEN (OLD."deletedAt" IS NULL AND NEW."deletedAt" IS NOT NULL)
      EXECUTE FUNCTION "quicksystems"."developer_platform_purge_deleted_owner"();
  END IF;
END $$;
