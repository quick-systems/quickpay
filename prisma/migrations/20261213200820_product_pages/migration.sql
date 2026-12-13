-- Public product pages for checkout buttons, and websites that only sell through them.
ALTER TABLE "quicksystems"."websites" ADD COLUMN IF NOT EXISTS "linkOnly" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "quicksystems"."checkout_buttons" ADD COLUMN IF NOT EXISTS "pageEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "quicksystems"."checkout_buttons" ADD COLUMN IF NOT EXISTS "pageSlug" TEXT;
ALTER TABLE "quicksystems"."checkout_buttons" ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "quicksystems"."checkout_buttons" ADD COLUMN IF NOT EXISTS "imageUrl" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'checkout_buttons_page_slug_check' AND conrelid = '"quicksystems"."checkout_buttons"'::regclass) THEN
    ALTER TABLE "quicksystems"."checkout_buttons" ADD CONSTRAINT "checkout_buttons_page_slug_check" CHECK ("pageSlug" IS NULL OR "pageSlug" ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'checkout_buttons_page_needs_slug_check' AND conrelid = '"quicksystems"."checkout_buttons"'::regclass) THEN
    ALTER TABLE "quicksystems"."checkout_buttons" ADD CONSTRAINT "checkout_buttons_page_needs_slug_check" CHECK (NOT "pageEnabled" OR "pageSlug" IS NOT NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'checkout_buttons_description_length_check' AND conrelid = '"quicksystems"."checkout_buttons"'::regclass) THEN
    ALTER TABLE "quicksystems"."checkout_buttons" ADD CONSTRAINT "checkout_buttons_description_length_check" CHECK ("description" IS NULL OR char_length("description") <= 2000);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'checkout_buttons_image_url_check' AND conrelid = '"quicksystems"."checkout_buttons"'::regclass) THEN
    ALTER TABLE "quicksystems"."checkout_buttons" ADD CONSTRAINT "checkout_buttons_image_url_check" CHECK ("imageUrl" IS NULL OR ("imageUrl" LIKE 'https://%' AND char_length("imageUrl") <= 512));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "checkout_buttons_pageSlug_key" ON "quicksystems"."checkout_buttons"("pageSlug");
