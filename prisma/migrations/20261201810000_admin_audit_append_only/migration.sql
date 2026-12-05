CREATE OR REPLACE FUNCTION "quicksystems"."admin_audit_log_append_only"() RETURNS trigger
LANGUAGE plpgsql SET search_path = quicksystems, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'admin_audit_log is append only' USING ERRCODE = 'insufficient_privilege';
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'admin_audit_log_append_only'
      AND tgrelid = '"quicksystems"."admin_audit_log"'::regclass
  ) THEN
    CREATE TRIGGER "admin_audit_log_append_only"
      BEFORE UPDATE OR DELETE ON "quicksystems"."admin_audit_log"
      FOR EACH ROW EXECUTE FUNCTION "quicksystems"."admin_audit_log_append_only"();
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'admin_audit_log_no_truncate'
      AND tgrelid = '"quicksystems"."admin_audit_log"'::regclass
  ) THEN
    CREATE TRIGGER "admin_audit_log_no_truncate"
      BEFORE TRUNCATE ON "quicksystems"."admin_audit_log"
      FOR EACH STATEMENT EXECUTE FUNCTION "quicksystems"."admin_audit_log_append_only"();
  END IF;
END $$;
