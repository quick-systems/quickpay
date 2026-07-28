-- Subscriptions are replaced by a per-sale fee: everyone can sell, Pro pays a
-- lower percentage instead of unlocking the ability to sell at all.
ALTER TABLE "quicksystems"."users" ADD COLUMN "feePercentOverride" DECIMAL(5,2);

-- Websites and guilds no longer need a subscription to take payments.
ALTER TABLE "quicksystems"."websites" ALTER COLUMN "subscribed" SET DEFAULT true;
ALTER TABLE "quicksystems"."guilds" ALTER COLUMN "subscribed" SET DEFAULT true;
UPDATE "quicksystems"."websites" SET "subscribed" = true;
UPDATE "quicksystems"."guilds" SET "subscribed" = true;
