INSERT INTO "quicksystems"."theme_slugs" ("slug", "ownerId")
VALUES ('prism', NULL), ('forge', NULL), ('realm', NULL)
ON CONFLICT ("slug") DO NOTHING;
