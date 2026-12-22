-- A website's domain is verified with a DNS TXT record before its checkout buttons take payments.
-- Additive only: quickshop's copy of the schema does not need these columns.
ALTER TABLE "quicksystems"."websites" ADD COLUMN "domainToken" TEXT;
ALTER TABLE "quicksystems"."websites" ADD COLUMN "domainVerifiedAt" TIMESTAMP(3);
ALTER TABLE "quicksystems"."websites" ADD COLUMN "domainClaimedAt" TIMESTAMP(3);

-- Every website that exists now keeps working: it counts as verified from this migration on.
UPDATE "quicksystems"."websites" SET "domainVerifiedAt" = CURRENT_TIMESTAMP, "domainClaimedAt" = "createdAt" WHERE "domainVerifiedAt" IS NULL;
