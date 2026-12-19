-- Per-website checkout identity for Stripe Checkout's branding_settings and custom_text:
-- the name, logo and icon buyers see on that website's checkout, and a short message above
-- the pay button. Empty means the Stripe account's own branding applies, as before.
ALTER TABLE "quicksystems"."websites" ADD COLUMN IF NOT EXISTS "checkoutDisplayName" TEXT;
ALTER TABLE "quicksystems"."websites" ADD COLUMN IF NOT EXISTS "checkoutLogoUrl" TEXT;
ALTER TABLE "quicksystems"."websites" ADD COLUMN IF NOT EXISTS "checkoutIconUrl" TEXT;
ALTER TABLE "quicksystems"."websites" ADD COLUMN IF NOT EXISTS "checkoutMessage" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'websites_checkout_display_name_check' AND conrelid = '"quicksystems"."websites"'::regclass) THEN
    ALTER TABLE "quicksystems"."websites" ADD CONSTRAINT "websites_checkout_display_name_check"
      CHECK ("checkoutDisplayName" IS NULL OR char_length("checkoutDisplayName") BETWEEN 1 AND 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'websites_checkout_logo_url_check' AND conrelid = '"quicksystems"."websites"'::regclass) THEN
    ALTER TABLE "quicksystems"."websites" ADD CONSTRAINT "websites_checkout_logo_url_check"
      CHECK ("checkoutLogoUrl" IS NULL OR (char_length("checkoutLogoUrl") <= 500 AND "checkoutLogoUrl" LIKE 'https://%'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'websites_checkout_icon_url_check' AND conrelid = '"quicksystems"."websites"'::regclass) THEN
    ALTER TABLE "quicksystems"."websites" ADD CONSTRAINT "websites_checkout_icon_url_check"
      CHECK ("checkoutIconUrl" IS NULL OR (char_length("checkoutIconUrl") <= 500 AND "checkoutIconUrl" LIKE 'https://%'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'websites_checkout_message_check' AND conrelid = '"quicksystems"."websites"'::regclass) THEN
    ALTER TABLE "quicksystems"."websites" ADD CONSTRAINT "websites_checkout_message_check"
      CHECK ("checkoutMessage" IS NULL OR char_length("checkoutMessage") BETWEEN 1 AND 500);
  END IF;
END $$;
