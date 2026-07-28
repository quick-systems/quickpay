-- Per-event notification preferences get their own column. Previously the whole
-- PHP notification config (enabled + per-event flags) was migrated into the
-- webhookUrl text column, so the settings UI showed raw JSON. webhookUrl now
-- holds only a URL again; these flags live here.
ALTER TABLE "quicksystems"."guilds" ADD COLUMN IF NOT EXISTS "notifications" JSONB;
