-- Pay links now carry the state of the checkout behind them, so the bot can
-- update the buyer's Discord message when a payment is canceled or expires.
-- Neither outcome creates a sale, so nothing else in the database records them.
CREATE TYPE "quicksystems"."CheckoutStatus" AS ENUM ('PENDING', 'CANCELED', 'EXPIRED');

-- A pay link is a short-lived redirect, so the existing rows are cleared rather
-- than backfilled: the sessionId they would need is not recoverable, and every
-- row predating this migration is at most a day old anyway.
DELETE FROM "quicksystems"."pay_links";

ALTER TABLE "quicksystems"."pay_links"
  ADD COLUMN "sessionId" TEXT NOT NULL,
  ADD COLUMN "guildId" TEXT,
  ADD COLUMN "discordUserId" TEXT,
  ADD COLUMN "productName" TEXT,
  ADD COLUMN "status" "quicksystems"."CheckoutStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "announced" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS "pay_links_sessionId_key"
  ON "quicksystems"."pay_links"("sessionId");
CREATE INDEX IF NOT EXISTS "pay_links_status_announced_idx"
  ON "quicksystems"."pay_links"("status", "announced");
