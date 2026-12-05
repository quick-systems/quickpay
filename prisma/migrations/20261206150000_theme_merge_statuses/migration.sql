ALTER TABLE "quicksystems"."theme_submissions" DROP CONSTRAINT IF EXISTS "theme_submissions_status_check";
ALTER TABLE "quicksystems"."theme_submissions"
  ADD CONSTRAINT "theme_submissions_status_check"
  CHECK ("status" IN ('submitted', 'in_review', 'approved', 'merging', 'merged', 'merge_failed', 'publishing', 'publish_failed', 'rejected', 'published', 'withdrawn', 'error'));
