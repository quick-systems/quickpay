ALTER TABLE "quicksystems"."shops" ADD COLUMN IF NOT EXISTS "locale" TEXT NOT NULL DEFAULT 'en';
ALTER TABLE "quicksystems"."guilds" ADD COLUMN IF NOT EXISTS "locale" TEXT NOT NULL DEFAULT 'en';
ALTER TABLE "quicksystems"."guilds" ADD COLUMN IF NOT EXISTS "currency" "quicksystems"."Currency" NOT NULL DEFAULT 'PLN';
ALTER TABLE "quicksystems"."websites" ADD COLUMN IF NOT EXISTS "locale" TEXT NOT NULL DEFAULT 'en';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shops_locale_check' AND conrelid = '"quicksystems"."shops"'::regclass) THEN
    ALTER TABLE "quicksystems"."shops" ADD CONSTRAINT "shops_locale_check" CHECK ("locale" IN ('en', 'pl', 'de', 'fr', 'es', 'it', 'pt', 'cs'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'guilds_locale_check' AND conrelid = '"quicksystems"."guilds"'::regclass) THEN
    ALTER TABLE "quicksystems"."guilds" ADD CONSTRAINT "guilds_locale_check" CHECK ("locale" IN ('en', 'pl', 'de', 'fr', 'es', 'it', 'pt', 'cs'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'websites_locale_check' AND conrelid = '"quicksystems"."websites"'::regclass) THEN
    ALTER TABLE "quicksystems"."websites" ADD CONSTRAINT "websites_locale_check" CHECK ("locale" IN ('en', 'pl', 'de', 'fr', 'es', 'it', 'pt', 'cs'));
  END IF;
END $$;

UPDATE "quicksystems"."guilds" g
SET "currency" = p."currency"
FROM (
  SELECT DISTINCT ON ("guildId") "guildId", "currency"
  FROM "quicksystems"."guild_products"
  ORDER BY "guildId", "createdAt" ASC
) p
WHERE p."guildId" = g."id";
