ALTER TABLE "quicksystems"."shops" DROP CONSTRAINT IF EXISTS "shops_locale_check";
ALTER TABLE "quicksystems"."shops" ADD CONSTRAINT "shops_locale_check" CHECK ("locale" IN ('en', 'pl', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'sv', 'nb', 'da', 'fi', 'cs', 'sk', 'hu', 'ro', 'tr', 'uk', 'ja'));
ALTER TABLE "quicksystems"."guilds" DROP CONSTRAINT IF EXISTS "guilds_locale_check";
ALTER TABLE "quicksystems"."guilds" ADD CONSTRAINT "guilds_locale_check" CHECK ("locale" IN ('en', 'pl', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'sv', 'nb', 'da', 'fi', 'cs', 'sk', 'hu', 'ro', 'tr', 'uk', 'ja'));
ALTER TABLE "quicksystems"."websites" DROP CONSTRAINT IF EXISTS "websites_locale_check";
ALTER TABLE "quicksystems"."websites" ADD CONSTRAINT "websites_locale_check" CHECK ("locale" IN ('en', 'pl', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'sv', 'nb', 'da', 'fi', 'cs', 'sk', 'hu', 'ro', 'tr', 'uk', 'ja'));
