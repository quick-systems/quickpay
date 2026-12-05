CREATE TABLE IF NOT EXISTS "quicksystems"."rate_limits" (
  "key" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 0,
  "resetAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "rate_limits_pkey" PRIMARY KEY ("key")
);

CREATE INDEX IF NOT EXISTS "rate_limits_resetAt_idx" ON "quicksystems"."rate_limits"("resetAt");
