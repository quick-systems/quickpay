-- Short redirect links for Stripe's hosted checkout URLs, so the Discord bot
-- can hand out a URL that fits the 512 character cap on a link button.
CREATE TABLE IF NOT EXISTS "quicksystems"."pay_links" (
  "id" TEXT PRIMARY KEY,
  "url" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "pay_links_expiresAt_idx"
  ON "quicksystems"."pay_links"("expiresAt");
