ALTER TABLE "quicksystems"."sales"
  ADD COLUMN IF NOT EXISTS "disputeId" TEXT,
  ADD COLUMN IF NOT EXISTS "disputeStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "disputeReason" TEXT,
  ADD COLUMN IF NOT EXISTS "disputedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "disputeClosedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "disputeOutcome" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sales_disputeOutcome_check'
      AND conrelid = '"quicksystems"."sales"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."sales"
      ADD CONSTRAINT "sales_disputeOutcome_check"
      CHECK ("disputeOutcome" IS NULL OR "disputeOutcome" IN ('won', 'lost', 'other'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "sales_disputeId_idx" ON "quicksystems"."sales"("disputeId");

CREATE TABLE IF NOT EXISTS "quicksystems"."sale_disputes" (
  "id" TEXT NOT NULL,
  "saleId" TEXT NOT NULL,
  "status" TEXT,
  "reason" TEXT,
  "outcome" TEXT,
  "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sale_disputes_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sale_disputes_saleId_fkey'
      AND conrelid = '"quicksystems"."sale_disputes"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."sale_disputes"
      ADD CONSTRAINT "sale_disputes_saleId_fkey"
      FOREIGN KEY ("saleId") REFERENCES "quicksystems"."sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sale_disputes_outcome_check'
      AND conrelid = '"quicksystems"."sale_disputes"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."sale_disputes"
      ADD CONSTRAINT "sale_disputes_outcome_check"
      CHECK ("outcome" IS NULL OR "outcome" IN ('won', 'lost', 'other'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "sale_disputes_saleId_idx" ON "quicksystems"."sale_disputes"("saleId");

INSERT INTO "quicksystems"."sale_disputes" ("id", "saleId", "status", "reason", "outcome", "openedAt", "closedAt")
SELECT s."disputeId",
       s."id",
       s."disputeStatus",
       s."disputeReason",
       CASE WHEN s."disputeClosedAt" IS NOT NULL THEN s."disputeOutcome" END,
       coalesce(s."disputedAt", s."createdAt"),
       s."disputeClosedAt"
FROM "quicksystems"."sales" s
WHERE s."disputeId" IS NOT NULL
ON CONFLICT ("id") DO NOTHING;
