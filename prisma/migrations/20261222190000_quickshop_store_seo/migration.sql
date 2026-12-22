-- Store SEO and public server details (prisma/schema.prisma, model Shop).
-- Additive only: every column is nullable and has no default, so existing rows and the running
-- app are unaffected. Apply before deploying the code that reads these columns.
ALTER TABLE "quicksystems"."shops" ADD COLUMN IF NOT EXISTS "seoIndexing" BOOLEAN;
ALTER TABLE "quicksystems"."shops" ADD COLUMN IF NOT EXISTS "seoTitle" TEXT;
ALTER TABLE "quicksystems"."shops" ADD COLUMN IF NOT EXISTS "seoDescription" TEXT;
ALTER TABLE "quicksystems"."shops" ADD COLUMN IF NOT EXISTS "preferredDomain" TEXT;
ALTER TABLE "quicksystems"."shops" ADD COLUMN IF NOT EXISTS "serverInfo" JSONB;
ALTER TABLE "quicksystems"."shops" ADD COLUMN IF NOT EXISTS "showServerDetails" BOOLEAN;
