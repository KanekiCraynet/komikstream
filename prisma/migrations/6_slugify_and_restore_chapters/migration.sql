-- QC 2026-12-12: "slugnya kok nda sesuai, chapternya mana?"
-- Root cause: migration 2 set Komik.slug = old mangaId, which is a UUID for
-- most titles (29/30 on catalog page 1), while KomikChapter.mangaSlug held
-- the real slug (e.g. disastrous-necromancer). The komikId join therefore
-- failed and those chapters were deleted as orphans (backed up in
-- _backup_komikchapter_orphans / _backup_komikchapter_cols).
-- Fix: slugify titles where slug is UUID/cuid-like, then restore chapter
-- rows from backups + metadata JSON so detail lists and reader resolve.
-- Defensive/idempotent: guarded dynamic SQL, upserts on chapterId.

-- ---------------------------------------------------------- slugify titles
WITH desired AS (
  SELECT k."id",
         NULLIF(trim(both '-' FROM regexp_replace(lower(k."title"), '[^a-z0-9]+', '-', 'g')), '') AS base
  FROM "Komik" k
  WHERE k."slug" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR k."slug" = k."id"
     OR k."slug" ~ '^c[a-z0-9]{24}$'
), numbered AS (
  SELECT d."id",
         COALESCE(d.base, 'komik') AS base,
         row_number() OVER (PARTITION BY COALESCE(d.base, 'komik') ORDER BY d."id") AS rn
  FROM desired d
)
UPDATE "Komik" k
SET "slug" = CASE
  WHEN n.rn > 1 THEN n.base || '-' || n.rn
  WHEN EXISTS (SELECT 1 FROM "Komik" o WHERE o."slug" = n.base AND o."id" <> k."id")
    THEN n.base || '-' || substr(md5(k."id"), 1, 6)
  ELSE n.base END
FROM numbered n
WHERE n."id" = k."id";

-- ------------------------------------------- restore chapters from backups
-- _backup_komikchapter_cols: id, chapterId, mangaSlug, mangaTitle (no images)
-- _backup_komikchapter_orphans: full pre-drop row (may include images)
DO $$
DECLARE tbl text; has_images boolean; has_title boolean;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['_backup_komikchapter_orphans', '_backup_komikchapter_cols'] LOOP
    IF to_regclass(format('%I', tbl)) IS NULL THEN CONTINUE; END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_name = tbl AND column_name = 'chapterId') THEN CONTINUE; END IF;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_name = tbl AND column_name = 'images'),
           EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_name = tbl AND column_name = 'mangaTitle')
      INTO has_images, has_title;
    EXECUTE format($q$
      INSERT INTO "KomikChapter" ("id", "komikId", "chapterId", "images", "createdAt", "updatedAt")
      SELECT md5(b."chapterId"), k."id", b."chapterId",
             %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      FROM %I b
      JOIN "Komik" k ON k."slug" = b."mangaSlug"
        %s
      WHERE b."chapterId" ~ '^[A-Za-z0-9._-]+$' AND length(b."chapterId") < 200
      ON CONFLICT ("chapterId") DO UPDATE
        SET "komikId" = EXCLUDED."komikId",
            "images" = COALESCE("KomikChapter"."images", EXCLUDED."images")
    $q$,
      CASE WHEN has_images THEN 'b."images"' ELSE 'NULL' END,
      tbl,
      CASE WHEN has_title THEN 'OR k."title" = b."mangaTitle"' ELSE '' END);
  END LOOP;
END $$;

-- ------------------------------- latestChapterId from _backup_komik_cols
DO $$ BEGIN
  IF to_regclass('"_backup_komik_cols"') IS NOT NULL AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = '_backup_komik_cols' AND column_name = 'latestChapterId') THEN
    INSERT INTO "KomikChapter" ("id", "komikId", "chapterId", "images", "createdAt", "updatedAt")
    SELECT md5(b."latestChapterId"), k."id", b."latestChapterId", NULL,
           CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    FROM "_backup_komik_cols" b JOIN "Komik" k ON k."id" = b."id"
    WHERE b."latestChapterId" ~ '^[A-Za-z0-9._-]+$' AND length(b."latestChapterId") < 200
    ON CONFLICT ("chapterId") DO NOTHING;
  END IF;
END $$;

-- --------------------- chapter rows from metadata JSON (chapters/genres[0])
INSERT INTO "KomikChapter" ("id", "komikId", "chapterId", "images", "createdAt", "updatedAt")
SELECT md5(c.slug), k."id", c.slug, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Komik" k
CROSS JOIN LATERAL (
  SELECT DISTINCT elem ->> 'slug' AS slug
  FROM jsonb_array_elements(
         (CASE WHEN jsonb_typeof(k."chapters" -> 0 -> 'chapters') = 'array'
               THEN k."chapters" -> 0 -> 'chapters' ELSE '[]'::jsonb END)
         || (CASE WHEN jsonb_typeof(k."genres" -> 0 -> 'chapters') = 'array'
               THEN k."genres" -> 0 -> 'chapters' ELSE '[]'::jsonb END)) elem
) c
WHERE c.slug ~ '^[A-Za-z0-9._-]+$' AND length(c.slug) < 200
ON CONFLICT ("chapterId") DO NOTHING;
