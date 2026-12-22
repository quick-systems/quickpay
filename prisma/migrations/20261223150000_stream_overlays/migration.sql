-- Stream overlays: stored alert and supporter list settings, a separate link for the recent supporters widget,
-- monthly goals and a custom goal look. Every column is optional, so existing rows keep their current behaviour.
ALTER TABLE "quicksystems"."tip_settings" ADD COLUMN IF NOT EXISTS "overlay" JSONB;
ALTER TABLE "quicksystems"."tip_settings" ADD COLUMN IF NOT EXISTS "supportersToken" TEXT;
ALTER TABLE "quicksystems"."tip_settings" ADD COLUMN IF NOT EXISTS "supportersTestAt" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "tip_settings_supportersToken_key" ON "quicksystems"."tip_settings"("supportersToken");

ALTER TABLE "quicksystems"."goals" ADD COLUMN IF NOT EXISTS "period" TEXT;
ALTER TABLE "quicksystems"."goals" ADD COLUMN IF NOT EXISTS "timezone" TEXT;
ALTER TABLE "quicksystems"."goals" ADD COLUMN IF NOT EXISTS "look" JSONB;
