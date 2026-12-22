-- Shared plan contract: website products can be switched off, so a seller above the active-product limit can
-- free a slot without deleting anything. Every existing product stays active.
ALTER TABLE "quicksystems"."checkout_buttons" ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT true;
