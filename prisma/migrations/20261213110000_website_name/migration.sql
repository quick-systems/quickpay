ALTER TABLE "quicksystems"."websites" ADD COLUMN IF NOT EXISTS "name" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'websites_name_length_check' AND conrelid = '"quicksystems"."websites"'::regclass) THEN
    ALTER TABLE "quicksystems"."websites" ADD CONSTRAINT "websites_name_length_check" CHECK ("name" IS NULL OR char_length("name") BETWEEN 1 AND 60);
  END IF;
END $$;

-- Account deletion renames the domain to deleted-<id>.invalid, and the name goes with it.
CREATE OR REPLACE FUNCTION "quicksystems"."websites_scrub_name"() RETURNS trigger
LANGUAGE plpgsql SET search_path = quicksystems, pg_temp AS $$
BEGIN
  IF NEW."domain" LIKE 'deleted-%.invalid' THEN
    NEW."name" := NULL;
  END IF;
  RETURN NEW;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'websites_scrub_name'
      AND tgrelid = '"quicksystems"."websites"'::regclass
  ) THEN
    CREATE TRIGGER "websites_scrub_name"
      BEFORE INSERT OR UPDATE ON "quicksystems"."websites"
      FOR EACH ROW EXECUTE FUNCTION "quicksystems"."websites_scrub_name"();
  END IF;
END $$;
