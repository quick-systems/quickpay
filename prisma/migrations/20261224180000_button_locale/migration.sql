-- The language of one website product: its page, button, popup and Stripe Checkout. Empty means the website's
-- language, so every existing product keeps speaking the one it speaks now.
ALTER TABLE "quicksystems"."checkout_buttons" ADD COLUMN IF NOT EXISTS "locale" TEXT;

-- The language of a goal's bar and stream overlay. Empty means the language of the page or the link it is shown on.
ALTER TABLE "quicksystems"."goals" ADD COLUMN IF NOT EXISTS "locale" TEXT;
