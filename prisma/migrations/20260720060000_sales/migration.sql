-- Payments taken through a website button or the Discord bot. Shop orders live
-- in the orders table and belong to quickshop; these are quickpay's own sales.
CREATE TYPE "quicksystems"."SaleSource" AS ENUM ('WEBSITE', 'GUILD');

CREATE TABLE "quicksystems"."sales" (
    "id" TEXT NOT NULL DEFAULT ('sale_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
    "sellerId" TEXT NOT NULL,
    "source" "quicksystems"."SaleSource" NOT NULL,
    "websiteId" TEXT,
    "buttonId" TEXT,
    "guildId" TEXT,
    "itemName" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" "quicksystems"."Currency" NOT NULL DEFAULT 'PLN',
    "applicationFeeAmount" INTEGER,
    "customerEmail" TEXT,
    "paymentIntentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "sales_paymentIntentId_key" ON "quicksystems"."sales"("paymentIntentId");
CREATE INDEX "sales_sellerId_idx" ON "quicksystems"."sales"("sellerId");
CREATE INDEX "sales_createdAt_idx" ON "quicksystems"."sales"("createdAt");

ALTER TABLE "quicksystems"."sales" ADD CONSTRAINT "sales_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quicksystems"."sales" ADD CONSTRAINT "sales_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "quicksystems"."websites"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "quicksystems"."sales" ADD CONSTRAINT "sales_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "quicksystems"."guilds"("id") ON DELETE SET NULL ON UPDATE CASCADE;
