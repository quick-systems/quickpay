-- Customers: internal notes a seller keeps about one of their buyers, and saved customer list filters.
-- A customer has no row of its own: it is worked out from the seller's sales every time, so a note
-- points at the customer by its key (a normalized email or a Discord user id, see src/lib/customers.js).
CREATE TABLE IF NOT EXISTS "quicksystems"."customer_notes" (
  "id" TEXT NOT NULL DEFAULT ('cnote_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "sellerId" TEXT NOT NULL,
  "customerKey" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "authorId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_notes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "quicksystems"."customer_segments" (
  "id" TEXT NOT NULL DEFAULT ('cseg_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "sellerId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "filters" JSONB NOT NULL DEFAULT '{}',
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_segments_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_notes_sellerId_fkey' AND conrelid = '"quicksystems"."customer_notes"'::regclass) THEN
    ALTER TABLE "quicksystems"."customer_notes" ADD CONSTRAINT "customer_notes_sellerId_fkey"
      FOREIGN KEY ("sellerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_notes_authorId_fkey' AND conrelid = '"quicksystems"."customer_notes"'::regclass) THEN
    ALTER TABLE "quicksystems"."customer_notes" ADD CONSTRAINT "customer_notes_authorId_fkey"
      FOREIGN KEY ("authorId") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_notes_body_length_check' AND conrelid = '"quicksystems"."customer_notes"'::regclass) THEN
    ALTER TABLE "quicksystems"."customer_notes" ADD CONSTRAINT "customer_notes_body_length_check" CHECK (char_length("body") BETWEEN 1 AND 2000);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_segments_sellerId_fkey' AND conrelid = '"quicksystems"."customer_segments"'::regclass) THEN
    ALTER TABLE "quicksystems"."customer_segments" ADD CONSTRAINT "customer_segments_sellerId_fkey"
      FOREIGN KEY ("sellerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_segments_createdById_fkey' AND conrelid = '"quicksystems"."customer_segments"'::regclass) THEN
    ALTER TABLE "quicksystems"."customer_segments" ADD CONSTRAINT "customer_segments_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "customer_notes_sellerId_customerKey_createdAt_idx" ON "quicksystems"."customer_notes"("sellerId", "customerKey", "createdAt");
CREATE INDEX IF NOT EXISTS "customer_segments_sellerId_createdAt_idx" ON "quicksystems"."customer_segments"("sellerId", "createdAt");

-- A deleted account's notes and saved filters go with it, like the rest of its team data. Notes and segments
-- it wrote in other sellers' workspaces stay with those sellers, no longer naming it.
CREATE OR REPLACE FUNCTION "quicksystems"."customers_purge_deleted_seller"() RETURNS trigger
LANGUAGE plpgsql SET search_path = quicksystems, pg_temp AS $$
BEGIN
  DELETE FROM "customer_notes" WHERE "sellerId" = NEW."id";
  DELETE FROM "customer_segments" WHERE "sellerId" = NEW."id";
  UPDATE "customer_notes" SET "authorId" = NULL WHERE "authorId" = NEW."id";
  UPDATE "customer_segments" SET "createdById" = NULL WHERE "createdById" = NEW."id";
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'customers_purge_deleted_seller'
      AND tgrelid = '"quicksystems"."users"'::regclass
  ) THEN
    CREATE TRIGGER "customers_purge_deleted_seller"
      AFTER UPDATE OF "deletedAt" ON "quicksystems"."users"
      FOR EACH ROW
      WHEN (OLD."deletedAt" IS NULL AND NEW."deletedAt" IS NOT NULL)
      EXECUTE FUNCTION "quicksystems"."customers_purge_deleted_seller"();
  END IF;
END $$;

-- Advanced team roles (Network): a member's own permission set. Empty means the role's defaults, and the
-- server ignores a stored set whenever the seller's plan does not include custom permissions.
ALTER TABLE "quicksystems"."team_members" ADD COLUMN IF NOT EXISTS "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
