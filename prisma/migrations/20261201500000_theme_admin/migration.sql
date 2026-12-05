CREATE TABLE IF NOT EXISTS "quicksystems"."admin_roles" (
  "userId" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "grantedBy" TEXT,
  CONSTRAINT "admin_roles_pkey" PRIMARY KEY ("userId", "role")
);

CREATE INDEX IF NOT EXISTS "admin_roles_role_idx"
  ON "quicksystems"."admin_roles"("role");

CREATE TABLE IF NOT EXISTS "quicksystems"."admin_audit_log" (
  "id" TEXT NOT NULL,
  "actorId" TEXT,
  "app" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT,
  "detail" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_audit_log_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "admin_audit_log_createdAt_idx"
  ON "quicksystems"."admin_audit_log"("createdAt");

CREATE INDEX IF NOT EXISTS "admin_audit_log_actorId_idx"
  ON "quicksystems"."admin_audit_log"("actorId");

CREATE INDEX IF NOT EXISTS "admin_audit_log_targetType_targetId_idx"
  ON "quicksystems"."admin_audit_log"("targetType", "targetId");

ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'published';
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "visibility" TEXT NOT NULL DEFAULT 'public';
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "version" TEXT;
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "submissionId" TEXT;
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3);
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "publishedBy" TEXT;
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "publishMode" TEXT;
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "premiumManaged" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3);
ALTER TABLE "quicksystems"."themes" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS "themes_status_idx"
  ON "quicksystems"."themes"("status");

ALTER TABLE "quicksystems"."theme_submissions" ADD COLUMN IF NOT EXISTS "reviewedBy" TEXT;
ALTER TABLE "quicksystems"."theme_submissions" ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);
ALTER TABLE "quicksystems"."theme_submissions" ADD COLUMN IF NOT EXISTS "reviewNote" TEXT;
ALTER TABLE "quicksystems"."theme_submissions" ADD COLUMN IF NOT EXISTS "mergeCommitSha" TEXT;
ALTER TABLE "quicksystems"."theme_submissions" ADD COLUMN IF NOT EXISTS "contentCheck" JSONB;
ALTER TABLE "quicksystems"."theme_submissions" ADD COLUMN IF NOT EXISTS "publishMode" TEXT;
ALTER TABLE "quicksystems"."theme_submissions" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3);
ALTER TABLE "quicksystems"."theme_submissions" ADD COLUMN IF NOT EXISTS "publishedBy" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'admin_roles_userId_fkey'
      AND conrelid = '"quicksystems"."admin_roles"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."admin_roles"
      ADD CONSTRAINT "admin_roles_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'admin_roles_grantedBy_fkey'
      AND conrelid = '"quicksystems"."admin_roles"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."admin_roles"
      ADD CONSTRAINT "admin_roles_grantedBy_fkey"
      FOREIGN KEY ("grantedBy") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'admin_roles_role_check'
      AND conrelid = '"quicksystems"."admin_roles"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."admin_roles"
      ADD CONSTRAINT "admin_roles_role_check"
      CHECK ("role" IN ('themes_admin'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'admin_audit_log_app_check'
      AND conrelid = '"quicksystems"."admin_audit_log"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."admin_audit_log"
      ADD CONSTRAINT "admin_audit_log_app_check"
      CHECK ("app" IN ('quickpay', 'quickshop'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'themes_status_check'
      AND conrelid = '"quicksystems"."themes"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."themes"
      ADD CONSTRAINT "themes_status_check"
      CHECK ("status" IN ('published', 'hidden', 'withdrawn', 'retired'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'themes_visibility_check'
      AND conrelid = '"quicksystems"."themes"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."themes"
      ADD CONSTRAINT "themes_visibility_check"
      CHECK ("visibility" IN ('public', 'unlisted', 'hidden'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'themes_publishMode_check'
      AND conrelid = '"quicksystems"."themes"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."themes"
      ADD CONSTRAINT "themes_publishMode_check"
      CHECK ("publishMode" IS NULL OR "publishMode" IN ('merged', 'manual'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'themes_submissionId_fkey'
      AND conrelid = '"quicksystems"."themes"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."themes"
      ADD CONSTRAINT "themes_submissionId_fkey"
      FOREIGN KEY ("submissionId") REFERENCES "quicksystems"."theme_submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'themes_publishedBy_fkey'
      AND conrelid = '"quicksystems"."themes"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."themes"
      ADD CONSTRAINT "themes_publishedBy_fkey"
      FOREIGN KEY ("publishedBy") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_submissions_reviewedBy_fkey'
      AND conrelid = '"quicksystems"."theme_submissions"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_submissions"
      ADD CONSTRAINT "theme_submissions_reviewedBy_fkey"
      FOREIGN KEY ("reviewedBy") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_submissions_publishedBy_fkey'
      AND conrelid = '"quicksystems"."theme_submissions"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_submissions"
      ADD CONSTRAINT "theme_submissions_publishedBy_fkey"
      FOREIGN KEY ("publishedBy") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_submissions_publishMode_check'
      AND conrelid = '"quicksystems"."theme_submissions"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_submissions"
      ADD CONSTRAINT "theme_submissions_publishMode_check"
      CHECK ("publishMode" IS NULL OR "publishMode" IN ('merged', 'manual'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_submissions_reviewNote_check'
      AND conrelid = '"quicksystems"."theme_submissions"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_submissions"
      ADD CONSTRAINT "theme_submissions_reviewNote_check"
      CHECK ("reviewNote" IS NULL OR char_length("reviewNote") <= 1000);
  END IF;
END $$;

UPDATE "quicksystems"."themes"
SET "status" = 'retired'
WHERE "status" = 'published' AND "data" IS NOT NULL AND jsonb_typeof("data") = 'object' AND "data"->>'retired' = 'true';

UPDATE "quicksystems"."themes"
SET "version" = "data"->>'version'
WHERE "version" IS NULL AND "data" IS NOT NULL AND jsonb_typeof("data") = 'object' AND jsonb_typeof("data"->'version') = 'string';

INSERT INTO "quicksystems"."theme_slugs" ("slug", "ownerId")
VALUES ('submissions', NULL)
ON CONFLICT ("slug") DO NOTHING;

CREATE OR REPLACE FUNCTION "quicksystems"."admin_roles_purge_deleted_owner"() RETURNS trigger
LANGUAGE plpgsql SET search_path = quicksystems, pg_temp AS $$
BEGIN
  DELETE FROM "admin_roles" WHERE "userId" = NEW."id";
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'admin_roles_purge_deleted_owner'
      AND tgrelid = '"quicksystems"."users"'::regclass
  ) THEN
    CREATE TRIGGER "admin_roles_purge_deleted_owner"
      AFTER UPDATE OF "deletedAt" ON "quicksystems"."users"
      FOR EACH ROW
      WHEN (OLD."deletedAt" IS NULL AND NEW."deletedAt" IS NOT NULL)
      EXECUTE FUNCTION "quicksystems"."admin_roles_purge_deleted_owner"();
  END IF;
END $$;
