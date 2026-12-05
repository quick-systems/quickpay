ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "previewStatus" TEXT;
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "previewSourceHash" TEXT;
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "previewGeneratedAt" TIMESTAMP(3);
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "previewCheckedAt" TIMESTAMP(3);
ALTER TABLE "quicksystems"."themes" ADD COLUMN IF NOT EXISTS "previewError" TEXT;

UPDATE "quicksystems"."themes"
SET "previewStatus" = CASE
  WHEN jsonb_typeof("data" -> 'previews') = 'array' AND jsonb_array_length("data" -> 'previews') > 0 THEN 'legacy'
  WHEN "image" IS NOT NULL THEN 'legacy'
  ELSE 'missing'
END
WHERE "previewStatus" IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'themes_previewStatus_check' AND conrelid = '"quicksystems"."themes"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."themes"
      ADD CONSTRAINT "themes_previewStatus_check"
      CHECK ("previewStatus" IS NULL OR "previewStatus" IN ('ready', 'stale', 'incomplete', 'invalid', 'missing', 'legacy'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "quicksystems"."theme_deletion_requests" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "themeId" TEXT,
  "kind" TEXT NOT NULL,
  "requesterId" TEXT,
  "draftId" TEXT,
  "submissionId" TEXT,
  "reason" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "stage" TEXT NOT NULL DEFAULT 'requested',
  "previousVisibility" TEXT,
  "branch" TEXT,
  "prNumber" INTEGER,
  "prUrl" TEXT,
  "headSha" TEXT,
  "mergeCommitSha" TEXT,
  "shopsReset" INTEGER,
  "error" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lockedAt" TIMESTAMP(3),
  "decidedBy" TEXT,
  "decidedAt" TIMESTAMP(3),
  "decisionNote" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "theme_deletion_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "theme_deletion_requests_slug_check" CHECK ("slug" ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  CONSTRAINT "theme_deletion_requests_kind_check" CHECK ("kind" IN ('submission', 'theme')),
  CONSTRAINT "theme_deletion_requests_status_check" CHECK ("status" IN ('pending', 'running', 'failed', 'rejected', 'completed')),
  CONSTRAINT "theme_deletion_requests_stage_check" CHECK ("stage" IN ('requested', 'pr_open', 'merged', 'verified', 'done')),
  CONSTRAINT "theme_deletion_requests_reason_check" CHECK ("reason" IS NULL OR char_length("reason") <= 500)
);

CREATE UNIQUE INDEX IF NOT EXISTS "theme_deletion_requests_active_slug_key"
  ON "quicksystems"."theme_deletion_requests" ("slug")
  WHERE "status" IN ('pending', 'running', 'failed');
CREATE INDEX IF NOT EXISTS "theme_deletion_requests_status_idx" ON "quicksystems"."theme_deletion_requests" ("status", "createdAt");
CREATE INDEX IF NOT EXISTS "theme_deletion_requests_pr_idx" ON "quicksystems"."theme_deletion_requests" ("prNumber");
CREATE INDEX IF NOT EXISTS "theme_deletion_requests_requester_idx" ON "quicksystems"."theme_deletion_requests" ("requesterId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'theme_deletion_requests_requesterId_fkey' AND conrelid = '"quicksystems"."theme_deletion_requests"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."theme_deletion_requests"
      ADD CONSTRAINT "theme_deletion_requests_requesterId_fkey"
      FOREIGN KEY ("requesterId") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "quicksystems"."theme_preview_runs" (
  "id" TEXT NOT NULL,
  "slugs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "status" TEXT NOT NULL,
  "trigger" TEXT,
  "branch" TEXT,
  "prNumber" INTEGER,
  "prUrl" TEXT,
  "headSha" TEXT,
  "mergeCommitSha" TEXT,
  "sourceHashes" JSONB NOT NULL DEFAULT '{}',
  "error" TEXT,
  "runUrl" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "theme_preview_runs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "theme_preview_runs_status_check" CHECK ("status" IN ('requested', 'generating', 'pr_open', 'merged', 'failed', 'noop'))
);
CREATE INDEX IF NOT EXISTS "theme_preview_runs_pr_idx" ON "quicksystems"."theme_preview_runs" ("prNumber");
CREATE INDEX IF NOT EXISTS "theme_preview_runs_created_idx" ON "quicksystems"."theme_preview_runs" ("createdAt");
