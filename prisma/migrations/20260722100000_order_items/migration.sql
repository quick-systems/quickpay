-- Store the cart breakdown on an order so the detail page can list every
-- product bought, not just a summary line.
ALTER TABLE "quicksystems"."orders" ADD COLUMN IF NOT EXISTS "items" JSONB;
