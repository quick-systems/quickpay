-- Legacy withdrawals already read as with_<hex>; keep that prefix.
ALTER TABLE "quicksystems"."withdrawals"
  ALTER COLUMN "id" SET DEFAULT ('with_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16));
