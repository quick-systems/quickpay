INSERT INTO "quicksystems"."theme_slugs" ("slug", "ownerId")
VALUES ('nebula', NULL), ('obsidian', NULL)
ON CONFLICT ("slug") DO NOTHING;
