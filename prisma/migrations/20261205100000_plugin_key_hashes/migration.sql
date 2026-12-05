ALTER TABLE "quicksystems"."credentials"
  ADD COLUMN IF NOT EXISTS "keyHash" TEXT,
  ADD COLUMN IF NOT EXISTS "keyPrefix" TEXT,
  ADD COLUMN IF NOT EXISTS "shopId" TEXT;

UPDATE "quicksystems"."credentials"
SET "keyHash" = encode(sha256(convert_to("value", 'UTF8')), 'hex'),
    "keyPrefix" = left("value", 8)
WHERE "value" IS NOT NULL
  AND ("keyHash" IS NULL OR "keyPrefix" IS NULL);

CREATE OR REPLACE FUNCTION "quicksystems"."credentials_hash_plugin_key"() RETURNS trigger
LANGUAGE plpgsql SET search_path = quicksystems, pg_temp AS $$
BEGIN
  IF NEW."value" IS NOT NULL THEN
    NEW."keyHash" := encode(sha256(convert_to(NEW."value", 'UTF8')), 'hex');
    NEW."keyPrefix" := left(NEW."value", 8);
  END IF;
  RETURN NEW;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'credentials_hash_plugin_key'
      AND tgrelid = '"quicksystems"."credentials"'::regclass
  ) THEN
    CREATE TRIGGER "credentials_hash_plugin_key"
      BEFORE INSERT OR UPDATE OF "value" ON "quicksystems"."credentials"
      FOR EACH ROW EXECUTE FUNCTION "quicksystems"."credentials_hash_plugin_key"();
  END IF;
END $$;

ALTER TABLE "quicksystems"."credentials" ALTER COLUMN "value" DROP NOT NULL;
ALTER TABLE "quicksystems"."credentials" ALTER COLUMN "keyHash" SET NOT NULL;
ALTER TABLE "quicksystems"."credentials" ALTER COLUMN "keyPrefix" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "credentials_keyHash_key" ON "quicksystems"."credentials"("keyHash");
CREATE INDEX IF NOT EXISTS "credentials_shopId_idx" ON "quicksystems"."credentials"("shopId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'credentials_shopId_fkey'
      AND conrelid = '"quicksystems"."credentials"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."credentials"
      ADD CONSTRAINT "credentials_shopId_fkey" FOREIGN KEY ("shopId")
      REFERENCES "quicksystems"."shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
