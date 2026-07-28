-- Expanding beyond PLN/USD/EUR so quickshop and quickpay work outside Poland.
-- These are all currencies Stripe settles in and that Checkout supports widely.
ALTER TYPE "quicksystems"."Currency" ADD VALUE IF NOT EXISTS 'GBP';
ALTER TYPE "quicksystems"."Currency" ADD VALUE IF NOT EXISTS 'CAD';
ALTER TYPE "quicksystems"."Currency" ADD VALUE IF NOT EXISTS 'AUD';
ALTER TYPE "quicksystems"."Currency" ADD VALUE IF NOT EXISTS 'CHF';
ALTER TYPE "quicksystems"."Currency" ADD VALUE IF NOT EXISTS 'SEK';
ALTER TYPE "quicksystems"."Currency" ADD VALUE IF NOT EXISTS 'NOK';
ALTER TYPE "quicksystems"."Currency" ADD VALUE IF NOT EXISTS 'DKK';
ALTER TYPE "quicksystems"."Currency" ADD VALUE IF NOT EXISTS 'CZK';
ALTER TYPE "quicksystems"."Currency" ADD VALUE IF NOT EXISTS 'BRL';
ALTER TYPE "quicksystems"."Currency" ADD VALUE IF NOT EXISTS 'JPY';
