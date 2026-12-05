CREATE TABLE IF NOT EXISTS "quicksystems"."promo_code_reservations" (
  "sessionId" TEXT NOT NULL,
  "codeId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "promo_code_reservations_pkey" PRIMARY KEY ("sessionId")
);

CREATE INDEX IF NOT EXISTS "promo_code_reservations_codeId_createdAt_idx"
  ON "quicksystems"."promo_code_reservations"("codeId", "createdAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'promo_code_reservations_codeId_fkey'
      AND conrelid = '"quicksystems"."promo_code_reservations"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."promo_code_reservations"
      ADD CONSTRAINT "promo_code_reservations_codeId_fkey"
      FOREIGN KEY ("codeId") REFERENCES "quicksystems"."promo_codes"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
