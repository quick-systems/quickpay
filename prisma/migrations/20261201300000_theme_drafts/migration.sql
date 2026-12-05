CREATE TABLE IF NOT EXISTS "quicksystems"."theme_drafts" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "baseThemeId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "theme_drafts_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_drafts_ownerId_fkey'
      AND conrelid = '"quicksystems"."theme_drafts"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_drafts"
      ADD CONSTRAINT "theme_drafts_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_drafts_status_check'
      AND conrelid = '"quicksystems"."theme_drafts"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_drafts"
      ADD CONSTRAINT "theme_drafts_status_check"
      CHECK ("status" IN ('draft', 'submitted', 'in_review', 'approved', 'rejected', 'published', 'withdrawn'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "theme_drafts_ownerId_idx"
  ON "quicksystems"."theme_drafts"("ownerId");

CREATE UNIQUE INDEX IF NOT EXISTS "theme_drafts_ownerId_slug_key"
  ON "quicksystems"."theme_drafts"("ownerId", "slug");

CREATE OR REPLACE FUNCTION "quicksystems"."theme_drafts_purge_deleted_owner"() RETURNS trigger
LANGUAGE plpgsql SET search_path = quicksystems, pg_temp AS $$
BEGIN
  DELETE FROM "theme_drafts" WHERE "ownerId" = NEW."id";
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'theme_drafts_purge_deleted_owner'
      AND tgrelid = '"quicksystems"."users"'::regclass
  ) THEN
    CREATE TRIGGER "theme_drafts_purge_deleted_owner"
      AFTER UPDATE OF "deletedAt" ON "quicksystems"."users"
      FOR EACH ROW
      WHEN (OLD."deletedAt" IS NULL AND NEW."deletedAt" IS NOT NULL)
      EXECUTE FUNCTION "quicksystems"."theme_drafts_purge_deleted_owner"();
  END IF;
END $$;
