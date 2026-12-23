-- quickshop: units held by open checkouts, so two buyers cannot pay for the last unit. Quickpay does not use it.
CREATE TABLE IF NOT EXISTS "quicksystems"."stock_holds" (
    "holdId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "sessionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_holds_pkey" PRIMARY KEY ("holdId", "productId")
);
CREATE INDEX IF NOT EXISTS "stock_holds_shopId_createdAt_idx" ON "quicksystems"."stock_holds" ("shopId", "createdAt");
