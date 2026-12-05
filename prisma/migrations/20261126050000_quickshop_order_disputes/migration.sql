ALTER TABLE "quicksystems"."orders"
  ADD COLUMN IF NOT EXISTS "refundedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "disputeId" TEXT,
  ADD COLUMN IF NOT EXISTS "disputeStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "disputedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "disputeClosedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "disputeOutcome" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_disputeOutcome_check'
      AND conrelid = '"quicksystems"."orders"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."orders"
      ADD CONSTRAINT "orders_disputeOutcome_check"
      CHECK ("disputeOutcome" IS NULL OR "disputeOutcome" IN ('won', 'lost', 'other'));
  END IF;
END $$;
