-- Server-mode categories: a shop (server) groups its products by mode
-- (SkyBlock, BedWars, ...), like the big Minecraft stores.
CREATE TABLE IF NOT EXISTS "quicksystems"."categories" (
  "id" TEXT PRIMARY KEY DEFAULT ('cat_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "shopId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "icon" TEXT,
  "position" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(),
  CONSTRAINT "categories_shopId_fkey" FOREIGN KEY ("shopId")
    REFERENCES "quicksystems"."shops"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "categories_shopId_idx" ON "quicksystems"."categories"("shopId");

-- Products optionally belong to a category. SET NULL so deleting a mode keeps
-- the products (they fall back to "All").
ALTER TABLE "quicksystems"."products" ADD COLUMN IF NOT EXISTS "categoryId" TEXT;
DO $$ BEGIN
  ALTER TABLE "quicksystems"."products" ADD CONSTRAINT "products_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "quicksystems"."categories"("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
