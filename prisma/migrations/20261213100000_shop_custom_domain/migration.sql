ALTER TABLE "quicksystems"."shops" ADD COLUMN IF NOT EXISTS "customDomain" TEXT;
ALTER TABLE "quicksystems"."shops" ADD COLUMN IF NOT EXISTS "customDomainVerifiedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "shops_customDomain_key" ON "quicksystems"."shops"("customDomain");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shops_custom_domain_check' AND conrelid = '"quicksystems"."shops"'::regclass) THEN
    ALTER TABLE "quicksystems"."shops" ADD CONSTRAINT "shops_custom_domain_check" CHECK (
      "customDomain" IS NULL OR (
        "customDomain" = lower("customDomain")
        AND char_length("customDomain") BETWEEN 4 AND 253
        AND "customDomain" ~ '^[a-z0-9.-]+$'
      )
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shops_custom_domain_verified_check' AND conrelid = '"quicksystems"."shops"'::regclass) THEN
    ALTER TABLE "quicksystems"."shops" ADD CONSTRAINT "shops_custom_domain_verified_check" CHECK ("customDomainVerifiedAt" IS NULL OR "customDomain" IS NOT NULL);
  END IF;
END $$;
