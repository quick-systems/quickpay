-- Per-shop evidence that a seller's server plugin is actually wired up.
--
-- Credential.lastUsedAt already records that *a* plugin authenticated, but the
-- stamp lives on the API key and one key may serve several shops, so it cannot
-- say which shop a plugin is polling for. authPluginShop() resolves the shop on
-- every request and can stamp it directly.
--
-- Nullable with no backfill: null means "no plugin has been seen for this shop
-- since this column existed", which is exactly what the dashboard should say.
-- The plugin polls continuously, so a live server fills this in on its next
-- request rather than needing history reconstructed.
ALTER TABLE "quicksystems"."shops"
  ADD COLUMN IF NOT EXISTS "lastPluginAt" TIMESTAMP(3);

-- networkIp reached production without a migration of its own, so the history
-- did not describe the table it manages. Recorded here, idempotently, so a
-- rebuild from these files produces the schema that is actually live.
ALTER TABLE "quicksystems"."shops"
  ADD COLUMN IF NOT EXISTS "networkIp" TEXT;
