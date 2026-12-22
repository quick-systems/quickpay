-- Affiliates as a Pro feature: a hold period before commission counts as approved, and a flag on referrals that look
-- like self-referrals (commission 0 until the seller clears it). Every existing referral keeps flag NULL.
ALTER TABLE "quicksystems"."users" ADD COLUMN IF NOT EXISTS "affiliateHoldDays" INTEGER NOT NULL DEFAULT 14;
ALTER TABLE "quicksystems"."affiliate_referrals" ADD COLUMN IF NOT EXISTS "flag" TEXT;

-- Scheduled promotions: a discount code can start at a set time. Existing codes have no start and keep working.
ALTER TABLE "quicksystems"."discount_codes" ADD COLUMN IF NOT EXISTS "startsAt" TIMESTAMP(3);

-- Seller notifications for websites: a sealed Discord webhook address and which events are posted. Off by default.
ALTER TABLE "quicksystems"."websites" ADD COLUMN IF NOT EXISTS "notifyWebhookUrl" TEXT;
ALTER TABLE "quicksystems"."websites" ADD COLUMN IF NOT EXISTS "notifications" JSONB;

-- Milestones already announced, so each is posted once even when sales are recorded at the same time.
CREATE TABLE IF NOT EXISTS "quicksystems"."seller_milestones" (
    "id" TEXT NOT NULL DEFAULT ('smile_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_milestones_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "seller_milestones_targetId_key_key" ON "quicksystems"."seller_milestones"("targetId", "key");
