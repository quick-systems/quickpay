ALTER TABLE "quicksystems"."products" ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "quicksystems"."products" ADD COLUMN IF NOT EXISTS "compareAtPrice" DECIMAL(12,2);
ALTER TABLE "quicksystems"."products" ADD COLUMN IF NOT EXISTS "hidden" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "quicksystems"."products" ADD COLUMN IF NOT EXISTS "maxPerOrder" INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_description_length_check' AND conrelid = '"quicksystems"."products"'::regclass) THEN
    ALTER TABLE "quicksystems"."products" ADD CONSTRAINT "products_description_length_check" CHECK ("description" IS NULL OR char_length("description") <= 500);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_compare_at_price_check' AND conrelid = '"quicksystems"."products"'::regclass) THEN
    ALTER TABLE "quicksystems"."products" ADD CONSTRAINT "products_compare_at_price_check" CHECK ("compareAtPrice" IS NULL OR "compareAtPrice" > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_max_per_order_check' AND conrelid = '"quicksystems"."products"'::regclass) THEN
    ALTER TABLE "quicksystems"."products" ADD CONSTRAINT "products_max_per_order_check" CHECK ("maxPerOrder" IS NULL OR "maxPerOrder" BETWEEN 1 AND 64);
  END IF;
END $$;
