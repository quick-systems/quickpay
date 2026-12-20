-- Per-shop look settings that quickshop layers on top of the shop's theme (palette, accent, fonts, header, products,
-- buttons, sections, footer). Validated by quickshop before it is written; NULL means the theme as it is.
-- Production already has this column from a manual change, so the statement is a no-op there.
ALTER TABLE "quicksystems"."shops" ADD COLUMN IF NOT EXISTS "appearance" JSONB;
