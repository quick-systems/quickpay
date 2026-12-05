INSERT INTO "quicksystems"."theme_slugs" ("slug", "ownerId")
VALUES ('daylight', NULL), ('neon', NULL), ('blocky', NULL), ('ink', NULL), ('kingdom', NULL), ('cyber', NULL), ('grove', NULL), ('lagoon', NULL)
ON CONFLICT ("slug") DO NOTHING;
