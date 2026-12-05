CREATE TABLE IF NOT EXISTS "quicksystems"."github_connections" (
  "userId" TEXT NOT NULL,
  "githubUserId" TEXT NOT NULL,
  "githubLogin" TEXT NOT NULL,
  "tokenCiphertext" TEXT NOT NULL,
  "tokenIv" TEXT NOT NULL,
  "tokenTag" TEXT NOT NULL,
  "keyVersion" INTEGER NOT NULL,
  "scopes" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  CONSTRAINT "github_connections_pkey" PRIMARY KEY ("userId")
);

CREATE INDEX IF NOT EXISTS "github_connections_githubUserId_idx"
  ON "quicksystems"."github_connections"("githubUserId");

CREATE TABLE IF NOT EXISTS "quicksystems"."theme_slugs" (
  "slug" TEXT NOT NULL,
  "ownerId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "theme_slugs_pkey" PRIMARY KEY ("slug")
);

CREATE INDEX IF NOT EXISTS "theme_slugs_ownerId_idx"
  ON "quicksystems"."theme_slugs"("ownerId");

CREATE TABLE IF NOT EXISTS "quicksystems"."theme_submissions" (
  "id" TEXT NOT NULL,
  "draftId" TEXT,
  "ownerId" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'submitted',
  "validation" JSONB NOT NULL DEFAULT '{}',
  "snapshot" JSONB NOT NULL,
  "prNumber" INTEGER,
  "prUrl" TEXT,
  "prState" TEXT,
  "prMergedAt" TIMESTAMP(3),
  "headSha" TEXT,
  "branch" TEXT,
  "forkFullName" TEXT,
  "lastSyncAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "theme_submissions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "theme_submissions_ownerId_createdAt_idx"
  ON "quicksystems"."theme_submissions"("ownerId", "createdAt");

CREATE INDEX IF NOT EXISTS "theme_submissions_draftId_idx"
  ON "quicksystems"."theme_submissions"("draftId");

CREATE INDEX IF NOT EXISTS "theme_submissions_slug_idx"
  ON "quicksystems"."theme_submissions"("slug");

CREATE INDEX IF NOT EXISTS "theme_submissions_status_idx"
  ON "quicksystems"."theme_submissions"("status");

CREATE TABLE IF NOT EXISTS "quicksystems"."theme_events" (
  "id" TEXT NOT NULL,
  "submissionId" TEXT,
  "draftId" TEXT,
  "themeId" TEXT,
  "actorId" TEXT,
  "actorKind" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "detail" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "theme_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "theme_events_submissionId_createdAt_idx"
  ON "quicksystems"."theme_events"("submissionId", "createdAt");

CREATE INDEX IF NOT EXISTS "theme_events_themeId_createdAt_idx"
  ON "quicksystems"."theme_events"("themeId", "createdAt");

CREATE INDEX IF NOT EXISTS "theme_events_actorId_idx"
  ON "quicksystems"."theme_events"("actorId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'github_connections_userId_fkey'
      AND conrelid = '"quicksystems"."github_connections"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."github_connections"
      ADD CONSTRAINT "github_connections_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_slugs_ownerId_fkey'
      AND conrelid = '"quicksystems"."theme_slugs"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_slugs"
      ADD CONSTRAINT "theme_slugs_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_slugs_slug_check'
      AND conrelid = '"quicksystems"."theme_slugs"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_slugs"
      ADD CONSTRAINT "theme_slugs_slug_check"
      CHECK ("slug" ~ '^[a-z0-9][a-z0-9_-]{0,63}$');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_submissions_ownerId_fkey'
      AND conrelid = '"quicksystems"."theme_submissions"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_submissions"
      ADD CONSTRAINT "theme_submissions_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_submissions_draftId_fkey'
      AND conrelid = '"quicksystems"."theme_submissions"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_submissions"
      ADD CONSTRAINT "theme_submissions_draftId_fkey"
      FOREIGN KEY ("draftId") REFERENCES "quicksystems"."theme_drafts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_submissions_status_check'
      AND conrelid = '"quicksystems"."theme_submissions"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_submissions"
      ADD CONSTRAINT "theme_submissions_status_check"
      CHECK ("status" IN ('submitted', 'in_review', 'approved', 'rejected', 'published', 'withdrawn', 'error'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_submissions_prState_check'
      AND conrelid = '"quicksystems"."theme_submissions"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_submissions"
      ADD CONSTRAINT "theme_submissions_prState_check"
      CHECK ("prState" IS NULL OR "prState" IN ('open', 'closed', 'merged'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_events_submissionId_fkey'
      AND conrelid = '"quicksystems"."theme_events"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_events"
      ADD CONSTRAINT "theme_events_submissionId_fkey"
      FOREIGN KEY ("submissionId") REFERENCES "quicksystems"."theme_submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_events_draftId_fkey'
      AND conrelid = '"quicksystems"."theme_events"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_events"
      ADD CONSTRAINT "theme_events_draftId_fkey"
      FOREIGN KEY ("draftId") REFERENCES "quicksystems"."theme_drafts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_events_actorKind_check'
      AND conrelid = '"quicksystems"."theme_events"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_events"
      ADD CONSTRAINT "theme_events_actorKind_check"
      CHECK ("actorKind" IN ('user', 'admin', 'system'));
  END IF;
END $$;

INSERT INTO "quicksystems"."theme_slugs" ("slug", "ownerId")
VALUES ('aurora', NULL), ('midnight', NULL), ('sakura', NULL), ('editor', NULL)
ON CONFLICT ("slug") DO NOTHING;

CREATE OR REPLACE FUNCTION "quicksystems"."github_connections_purge_deleted_owner"() RETURNS trigger
LANGUAGE plpgsql SET search_path = quicksystems, pg_temp AS $$
BEGIN
  DELETE FROM "github_connections" WHERE "userId" = NEW."id";
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'github_connections_purge_deleted_owner'
      AND tgrelid = '"quicksystems"."users"'::regclass
  ) THEN
    CREATE TRIGGER "github_connections_purge_deleted_owner"
      AFTER UPDATE OF "deletedAt" ON "quicksystems"."users"
      FOR EACH ROW
      WHEN (OLD."deletedAt" IS NULL AND NEW."deletedAt" IS NOT NULL)
      EXECUTE FUNCTION "quicksystems"."github_connections_purge_deleted_owner"();
  END IF;
END $$;
