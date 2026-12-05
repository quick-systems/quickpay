ALTER TABLE "quicksystems"."websites" ADD COLUMN IF NOT EXISTS "checkoutTheme" JSONB;
ALTER TABLE "quicksystems"."websites" ADD COLUMN IF NOT EXISTS "checkoutThemeDraft" JSONB;
ALTER TABLE "quicksystems"."websites" ADD COLUMN IF NOT EXISTS "checkoutThemeVariants" JSONB;
ALTER TABLE "quicksystems"."websites" ADD COLUMN IF NOT EXISTS "checkoutThemePublishedAt" TIMESTAMP(3);
ALTER TABLE "quicksystems"."guilds" ADD COLUMN IF NOT EXISTS "botTheme" JSONB;
ALTER TABLE "quicksystems"."guilds" ADD COLUMN IF NOT EXISTS "botThemeDraft" JSONB;
ALTER TABLE "quicksystems"."guilds" ADD COLUMN IF NOT EXISTS "botThemeVariants" JSONB;
ALTER TABLE "quicksystems"."guilds" ADD COLUMN IF NOT EXISTS "botThemePublishedAt" TIMESTAMP(3);
