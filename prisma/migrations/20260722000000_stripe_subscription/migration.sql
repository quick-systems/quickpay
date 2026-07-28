-- Pro subscription: store the Stripe customer + subscription so webhooks can
-- flip a user between Free and Pro. Shared users table (both apps).
ALTER TABLE "quicksystems"."users" ADD COLUMN IF NOT EXISTS "stripeCustomerId" TEXT;
ALTER TABLE "quicksystems"."users" ADD COLUMN IF NOT EXISTS "stripeSubscriptionId" TEXT;
