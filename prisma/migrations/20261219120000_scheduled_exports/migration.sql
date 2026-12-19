-- Scheduled exports: a seller's recurring CSV exports and the files they produced.
-- Files are stored gzip-compressed and sealed (AES-256-GCM) and deleted when they expire.
CREATE TABLE IF NOT EXISTS "quicksystems"."export_schedules" (
  "id" TEXT NOT NULL DEFAULT ('exs_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "sellerId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "frequency" TEXT NOT NULL,
  "scope" TEXT NOT NULL DEFAULT 'period',
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  "notify" BOOLEAN NOT NULL DEFAULT true,
  "locale" TEXT NOT NULL DEFAULT 'en',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "nextRunAt" TIMESTAMP(3) NOT NULL,
  "lockedUntil" TIMESTAMP(3),
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "export_schedules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "quicksystems"."export_files" (
  "id" TEXT NOT NULL DEFAULT ('exf_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "scheduleId" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "periodStart" TIMESTAMP(3) NOT NULL,
  "periodEnd" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3),
  "lockedUntil" TIMESTAMP(3),
  "rowCount" INTEGER,
  "byteSize" INTEGER,
  "content" BYTEA,
  "error" TEXT,
  "readyAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "export_files_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'export_schedules_sellerId_fkey' AND conrelid = '"quicksystems"."export_schedules"'::regclass) THEN
    ALTER TABLE "quicksystems"."export_schedules" ADD CONSTRAINT "export_schedules_sellerId_fkey"
      FOREIGN KEY ("sellerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'export_schedules_createdById_fkey' AND conrelid = '"quicksystems"."export_schedules"'::regclass) THEN
    ALTER TABLE "quicksystems"."export_schedules" ADD CONSTRAINT "export_schedules_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'export_schedules_kind_check' AND conrelid = '"quicksystems"."export_schedules"'::regclass) THEN
    ALTER TABLE "quicksystems"."export_schedules" ADD CONSTRAINT "export_schedules_kind_check" CHECK ("kind" IN ('sales', 'affiliate_referrals'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'export_schedules_frequency_check' AND conrelid = '"quicksystems"."export_schedules"'::regclass) THEN
    ALTER TABLE "quicksystems"."export_schedules" ADD CONSTRAINT "export_schedules_frequency_check" CHECK ("frequency" IN ('daily', 'weekly', 'monthly'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'export_schedules_scope_check' AND conrelid = '"quicksystems"."export_schedules"'::regclass) THEN
    ALTER TABLE "quicksystems"."export_schedules" ADD CONSTRAINT "export_schedules_scope_check" CHECK ("scope" IN ('period', 'all'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'export_files_scheduleId_fkey' AND conrelid = '"quicksystems"."export_files"'::regclass) THEN
    ALTER TABLE "quicksystems"."export_files" ADD CONSTRAINT "export_files_scheduleId_fkey"
      FOREIGN KEY ("scheduleId") REFERENCES "quicksystems"."export_schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'export_files_sellerId_fkey' AND conrelid = '"quicksystems"."export_files"'::regclass) THEN
    ALTER TABLE "quicksystems"."export_files" ADD CONSTRAINT "export_files_sellerId_fkey"
      FOREIGN KEY ("sellerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'export_files_status_check' AND conrelid = '"quicksystems"."export_files"'::regclass) THEN
    ALTER TABLE "quicksystems"."export_files" ADD CONSTRAINT "export_files_status_check" CHECK ("status" IN ('pending', 'ready', 'failed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'export_files_period_check' AND conrelid = '"quicksystems"."export_files"'::regclass) THEN
    ALTER TABLE "quicksystems"."export_files" ADD CONSTRAINT "export_files_period_check" CHECK ("periodEnd" > "periodStart");
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "export_schedules_active_nextRunAt_idx" ON "quicksystems"."export_schedules"("active", "nextRunAt");
CREATE INDEX IF NOT EXISTS "export_schedules_sellerId_idx" ON "quicksystems"."export_schedules"("sellerId");
-- One file per schedule and period, so two workers can never produce the same export twice.
CREATE UNIQUE INDEX IF NOT EXISTS "export_files_scheduleId_periodStart_key" ON "quicksystems"."export_files"("scheduleId", "periodStart");
CREATE INDEX IF NOT EXISTS "export_files_status_nextAttemptAt_idx" ON "quicksystems"."export_files"("status", "nextAttemptAt");
CREATE INDEX IF NOT EXISTS "export_files_sellerId_createdAt_idx" ON "quicksystems"."export_files"("sellerId", "createdAt");
CREATE INDEX IF NOT EXISTS "export_files_expiresAt_idx" ON "quicksystems"."export_files"("expiresAt");

CREATE OR REPLACE FUNCTION "quicksystems"."export_schedules_purge_deleted_owner"() RETURNS trigger
LANGUAGE plpgsql SET search_path = quicksystems, pg_temp AS $$
BEGIN
  DELETE FROM "export_schedules" WHERE "sellerId" = NEW."id";
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'export_schedules_purge_deleted_owner'
      AND tgrelid = '"quicksystems"."users"'::regclass
  ) THEN
    CREATE TRIGGER "export_schedules_purge_deleted_owner"
      AFTER UPDATE OF "deletedAt" ON "quicksystems"."users"
      FOR EACH ROW
      WHEN (OLD."deletedAt" IS NULL AND NEW."deletedAt" IS NOT NULL)
      EXECUTE FUNCTION "quicksystems"."export_schedules_purge_deleted_owner"();
  END IF;
END $$;
