INSERT INTO "quicksystems"."theme_slugs" ("slug", "ownerId")
VALUES ('raster', NULL), ('deco', NULL), ('fjord', NULL), ('holo', NULL), ('concrete', NULL), ('confetti', NULL), ('contour', NULL)
ON CONFLICT ("slug") DO NOTHING;
