DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'quicksystems' AND table_name = 'credentials' AND column_name = 'value'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM "quicksystems"."credentials"
      WHERE "value" IS NOT NULL
        AND ("keyHash" IS NULL OR "keyHash" <> encode(sha256(convert_to("value", 'UTF8')), 'hex'))
    ) THEN
      RAISE EXCEPTION 'a plugin key has no matching hash, refusing to drop the plaintext column';
    END IF;
  END IF;
END $$;

DROP TRIGGER IF EXISTS "credentials_hash_plugin_key" ON "quicksystems"."credentials";
DROP FUNCTION IF EXISTS "quicksystems"."credentials_hash_plugin_key"();
DROP INDEX IF EXISTS "quicksystems"."credentials_value_key";
ALTER TABLE "quicksystems"."credentials" DROP COLUMN IF EXISTS "value";
