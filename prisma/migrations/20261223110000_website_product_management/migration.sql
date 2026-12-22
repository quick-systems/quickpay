-- Website product management: stock without overselling, a quantity per checkout, scheduled publishing, and the
-- quantity each website sale was bought in. Every column is optional or has a default, so existing products keep
-- selling exactly as before (unlimited stock, one unit, no schedule).
ALTER TABLE "quicksystems"."checkout_buttons" ADD COLUMN IF NOT EXISTS "stockLimit" INTEGER;
ALTER TABLE "quicksystems"."checkout_buttons" ADD COLUMN IF NOT EXISTS "stockTaken" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "quicksystems"."checkout_buttons" ADD COLUMN IF NOT EXISTS "maxQuantity" INTEGER;
ALTER TABLE "quicksystems"."checkout_buttons" ADD COLUMN IF NOT EXISTS "publishAt" TIMESTAMP(3);
ALTER TABLE "quicksystems"."checkout_buttons" ADD COLUMN IF NOT EXISTS "unpublishAt" TIMESTAMP(3);

ALTER TABLE "quicksystems"."sales" ADD COLUMN IF NOT EXISTS "quantity" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS "quicksystems"."button_stock_holds" (
  "id" TEXT NOT NULL DEFAULT ('bsh_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "buttonId" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "status" TEXT NOT NULL DEFAULT 'held',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "button_stock_holds_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'button_stock_holds_buttonId_fkey' AND conrelid = '"quicksystems"."button_stock_holds"'::regclass) THEN
    ALTER TABLE "quicksystems"."button_stock_holds" ADD CONSTRAINT "button_stock_holds_buttonId_fkey"
      FOREIGN KEY ("buttonId") REFERENCES "quicksystems"."checkout_buttons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'button_stock_holds_status_check' AND conrelid = '"quicksystems"."button_stock_holds"'::regclass) THEN
    ALTER TABLE "quicksystems"."button_stock_holds" ADD CONSTRAINT "button_stock_holds_status_check" CHECK ("status" IN ('held', 'sold', 'released'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'button_stock_holds_quantity_check' AND conrelid = '"quicksystems"."button_stock_holds"'::regclass) THEN
    ALTER TABLE "quicksystems"."button_stock_holds" ADD CONSTRAINT "button_stock_holds_quantity_check" CHECK ("quantity" > 0);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "button_stock_holds_sessionId_key" ON "quicksystems"."button_stock_holds"("sessionId");
CREATE INDEX IF NOT EXISTS "button_stock_holds_buttonId_status_idx" ON "quicksystems"."button_stock_holds"("buttonId", "status");
CREATE INDEX IF NOT EXISTS "button_stock_holds_status_expiresAt_idx" ON "quicksystems"."button_stock_holds"("status", "expiresAt");
