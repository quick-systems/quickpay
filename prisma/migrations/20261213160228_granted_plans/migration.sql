-- A plan an admin gives a seller without a subscription, optionally until a date.
-- The seller gets the higher of this and accountType, which stays the subscription plan.
ALTER TABLE "quicksystems"."users" ADD COLUMN IF NOT EXISTS "grantedPlan" "quicksystems"."AccountType";
ALTER TABLE "quicksystems"."users" ADD COLUMN IF NOT EXISTS "grantedPlanUntil" TIMESTAMP(3);
ALTER TABLE "quicksystems"."users" ADD COLUMN IF NOT EXISTS "grantedPlanNote" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_granted_plan_check' AND conrelid = '"quicksystems"."users"'::regclass) THEN
    ALTER TABLE "quicksystems"."users" ADD CONSTRAINT "users_granted_plan_check" CHECK (
      ("grantedPlan" IS NULL AND "grantedPlanUntil" IS NULL AND "grantedPlanNote" IS NULL)
      OR ("grantedPlan" IS NOT NULL AND "grantedPlan" <> 'BASIC')
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_granted_plan_note_length_check' AND conrelid = '"quicksystems"."users"'::regclass) THEN
    ALTER TABLE "quicksystems"."users" ADD CONSTRAINT "users_granted_plan_note_length_check" CHECK ("grantedPlanNote" IS NULL OR char_length("grantedPlanNote") BETWEEN 1 AND 200);
  END IF;
END $$;
