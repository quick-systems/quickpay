-- Website webhook deliveries: one row per event sent to a seller's endpoint, kept so failed
-- deliveries are retried with backoff and sellers can see what was sent and what came back.
-- The body is stored sealed (AES-256-GCM) and cleared once it is no longer needed for a retry.
CREATE TABLE IF NOT EXISTS "quicksystems"."webhook_deliveries" (
  "id" TEXT NOT NULL DEFAULT ('whd_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "websiteId" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "event" TEXT NOT NULL,
  "dedupeKey" TEXT,
  "saleId" TEXT,
  "test" BOOLEAN NOT NULL DEFAULT false,
  "payload" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3),
  "lockedUntil" TIMESTAMP(3),
  "lastAttemptAt" TIMESTAMP(3),
  "lastStatus" INTEGER,
  "lastError" TEXT,
  "deliveredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "webhook_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "quicksystems"."webhook_delivery_attempts" (
  "id" TEXT NOT NULL DEFAULT ('wha_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "deliveryId" TEXT NOT NULL,
  "number" INTEGER NOT NULL,
  "manual" BOOLEAN NOT NULL DEFAULT false,
  "host" TEXT,
  "httpStatus" INTEGER,
  "error" TEXT,
  "durationMs" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "webhook_delivery_attempts_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'webhook_deliveries_websiteId_fkey' AND conrelid = '"quicksystems"."webhook_deliveries"'::regclass) THEN
    ALTER TABLE "quicksystems"."webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_websiteId_fkey"
      FOREIGN KEY ("websiteId") REFERENCES "quicksystems"."websites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'webhook_deliveries_sellerId_fkey' AND conrelid = '"quicksystems"."webhook_deliveries"'::regclass) THEN
    ALTER TABLE "quicksystems"."webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_sellerId_fkey"
      FOREIGN KEY ("sellerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'webhook_deliveries_saleId_fkey' AND conrelid = '"quicksystems"."webhook_deliveries"'::regclass) THEN
    ALTER TABLE "quicksystems"."webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_saleId_fkey"
      FOREIGN KEY ("saleId") REFERENCES "quicksystems"."sales"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'webhook_deliveries_status_check' AND conrelid = '"quicksystems"."webhook_deliveries"'::regclass) THEN
    ALTER TABLE "quicksystems"."webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_status_check"
      CHECK ("status" IN ('pending', 'retrying', 'delivered', 'failed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'webhook_deliveries_attempts_check' AND conrelid = '"quicksystems"."webhook_deliveries"'::regclass) THEN
    ALTER TABLE "quicksystems"."webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_attempts_check" CHECK ("attempts" BETWEEN 0 AND 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'webhook_delivery_attempts_deliveryId_fkey' AND conrelid = '"quicksystems"."webhook_delivery_attempts"'::regclass) THEN
    ALTER TABLE "quicksystems"."webhook_delivery_attempts" ADD CONSTRAINT "webhook_delivery_attempts_deliveryId_fkey"
      FOREIGN KEY ("deliveryId") REFERENCES "quicksystems"."webhook_deliveries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "webhook_deliveries_eventId_key" ON "quicksystems"."webhook_deliveries"("eventId");
-- One delivery per website and logical event (a sale's payment.completed, a dispute's close), so a
-- replayed Stripe event cannot queue the same notification twice. Test events have no key.
CREATE UNIQUE INDEX IF NOT EXISTS "webhook_deliveries_websiteId_dedupeKey_key" ON "quicksystems"."webhook_deliveries"("websiteId", "dedupeKey");
CREATE INDEX IF NOT EXISTS "webhook_deliveries_status_nextAttemptAt_idx" ON "quicksystems"."webhook_deliveries"("status", "nextAttemptAt");
CREATE INDEX IF NOT EXISTS "webhook_deliveries_websiteId_createdAt_idx" ON "quicksystems"."webhook_deliveries"("websiteId", "createdAt");
CREATE INDEX IF NOT EXISTS "webhook_deliveries_sellerId_createdAt_idx" ON "quicksystems"."webhook_deliveries"("sellerId", "createdAt");
CREATE INDEX IF NOT EXISTS "webhook_deliveries_saleId_idx" ON "quicksystems"."webhook_deliveries"("saleId");
CREATE INDEX IF NOT EXISTS "webhook_deliveries_createdAt_idx" ON "quicksystems"."webhook_deliveries"("createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "webhook_delivery_attempts_deliveryId_number_key" ON "quicksystems"."webhook_delivery_attempts"("deliveryId", "number");

-- A deleted account stops sending and keeps no copies of what it sent.
CREATE OR REPLACE FUNCTION "quicksystems"."webhook_deliveries_purge_deleted_owner"() RETURNS trigger
LANGUAGE plpgsql SET search_path = quicksystems, pg_temp AS $$
BEGIN
  DELETE FROM "webhook_deliveries" WHERE "sellerId" = NEW."id";
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'webhook_deliveries_purge_deleted_owner'
      AND tgrelid = '"quicksystems"."users"'::regclass
  ) THEN
    CREATE TRIGGER "webhook_deliveries_purge_deleted_owner"
      AFTER UPDATE OF "deletedAt" ON "quicksystems"."users"
      FOR EACH ROW
      WHEN (OLD."deletedAt" IS NULL AND NEW."deletedAt" IS NOT NULL)
      EXECUTE FUNCTION "quicksystems"."webhook_deliveries_purge_deleted_owner"();
  END IF;
END $$;
