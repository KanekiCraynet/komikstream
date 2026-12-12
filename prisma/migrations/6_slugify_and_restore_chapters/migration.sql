-- QC 2026-12-12: "slugnya kok nda sesuai, chapternya mana?"
-- Root cause: migration 2 set Komik.slug = old mangaId, which is a UUID for
-- most titles, while KomikChapter.mangaSlug held the real slug. The komikId
-- join therefore failed and those chapters were deleted as orphans (backed
-- up in _backup_komikchapter_orphans / _backup_komikchapter_cols).
-- Fix: slugify titles where slug is UUID/cuid-like, then restore chapter
-- rows from backups + metadata JSON.
-- Fully defensive: every section exception-wrapped (deploy never fails on a
-- data-shape surprise), existence checks for every assumed table/column,
-- DISTINCT ON dedupe before upsert (title join can multiply rows, which
-- makes ON CONFLICT DO UPDATE fail), text casts, PK-collision guard.

-- ---------------------------------------------------------- slugify titles
-- Two-phase: park desired rows on tmp slugs first so a new slug can never
-- collide with another row's old slug mid-UPDATE (unique checked per row).
DO $$ BEGIN
  IF to_regclass('"Komik"') IS NULL THEN RETURN; END IF;
  UPDATE "Komik" k SET "slug" = 'tmp-' || md5(k."id"::text)
  WHERE k."slug" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR k."slug" = k."id"::text
     OR k."slug" ~ '^c[a-z0-9]{24}$';
  WITH desired AS (
    SELECT k."id",
           COALESCE(NULLIF(trim(both '-' FROM
             regexp_replace(lower(COALESCE(k."title", '')), '[^a-z0-9]+', '-', 'g')), ''),
             'komik') AS base
    FROM "Komik" k WHERE k."slug" LIKE 'tmp-%'
  ), numbered AS (
    SELECT d."id", d.base,
           row_number() OVER (PARTITION BY d.base ORDER BY d."id") AS rn
    FROM desired d
  )
  UPDATE "Komik" k
  SET "slug" = CASE
    WHEN n.rn > 1 THEN n.base || '-' || substr(md5(k."id"::text), 1, 8)
    WHEN EXISTS (SELECT 1 FROM "Komik" o
                 WHERE o."slug" = n.base AND o."id" <> k."id")
      THEN n.base || '-' || substr(md5(k."id"::text), 1, 8)
    ELSE n.base END
  FROM numbered n WHERE n."id" = k."id";
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'migration 6 slugify skipped: %', SQLERRM;
END $$;

-- ------------------------------------------- restore chapters from backups
DO $$
DECLARE tbl text; img_expr text; join_expr text; has_slug boolean; has_title boolean;
BEGIN
  IF to_regclass('"KomikChapter"') IS NULL OR to_regclass('"Komik"') IS NULL THEN RETURN; END IF;
  FOREACH tbl IN ARRAY ARRAY['_backup_komikchapter_orphans', '_backup_komikchapter_cols'] LOOP
    BEGIN
      IF to_regclass(format('%I', tbl)) IS NULL THEN CONTINUE; END IF;
      IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_name = tbl AND column_name = 'chapterId') THEN CONTINUE; END IF;
      SELECT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_name = tbl AND column_name = 'mangaSlug'),
             EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_name = tbl AND column_name = 'mangaTitle')
        INTO has_slug, has_title;
      IF NOT has_slug AND NOT has_title THEN CONTINUE; END IF;
      -- images only when already json/jsonb; other types would fail the cast
      SELECT CASE WHEN data_type IN ('json','jsonb') THEN 'b."images"::jsonb' ELSE 'NULL' END
        INTO img_expr FROM information_schema.columns
       WHERE table_name = tbl AND column_name = 'images';
      img_expr := COALESCE(img_expr, 'NULL');
      join_expr := CASE
        WHEN has_slug AND has_title THEN 'k."slug" = b."mangaSlug"::text OR k."title" = b."mangaTitle"::text'
        WHEN has_slug THEN 'k."slug" = b."mangaSlug"::text'
        ELSE 'k."title" = b."mangaTitle"::text' END;
      EXECUTE format($q$
        INSERT INTO "KomikChapter" ("id", "komikId", "chapterId", "images", "createdAt", "updatedAt")
        SELECT DISTINCT ON (s.chapter_id) md5(s.chapter_id), s.komik_id, s.chapter_id,
               s.images, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
        FROM (
          SELECT b."chapterId"::text AS chapter_id, k."id" AS komik_id, %s AS images
          FROM %I b JOIN "Komik" k ON %s
          WHERE b."chapterId"::text ~ '^[A-Za-z0-9._-]+$'
            AND length(b."chapterId"::text) < 200
        ) s
        WHERE NOT EXISTS (SELECT 1 FROM "KomikChapter" e
                          WHERE e."id" = md5(s.chapter_id)
                            AND e."chapterId" <> s.chapter_id)
        ORDER BY s.chapter_id, (s.images IS NULL)
        ON CONFLICT ("chapterId") DO UPDATE
          SET "komikId" = EXCLUDED."komikId",
              "images" = COALESCE("KomikChapter"."images", EXCLUDED."images")
      $q$, img_expr, tbl, join_expr);
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'migration 6 restore from % skipped: %', tbl, SQLERRM;
    END;
  END LOOP;
END $$;

-- ------------------------------- latestChapterId from _backup_komik_cols
DO $$ BEGIN
  IF to_regclass('"KomikChapter"') IS NULL THEN RETURN; END IF;
  IF to_regclass('"_backup_komik_cols"') IS NOT NULL AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = '_backup_komik_cols' AND column_name = 'latestChapterId')
  AND EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = '_backup_komik_cols' AND column_name = 'id') THEN
    INSERT INTO "KomikChapter" ("id", "komikId", "chapterId", "images", "createdAt", "updatedAt")
    SELECT DISTINCT ON (b."latestChapterId"::text)
           md5(b."latestChapterId"::text), k."id", b."latestChapterId"::text, NULL,
           CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    FROM "_backup_komik_cols" b JOIN "Komik" k ON k."id"::text = b."id"::text
    WHERE b."latestChapterId"::text ~ '^[A-Za-z0-9._-]+$'
      AND length(b."latestChapterId"::text) < 200
      AND NOT EXISTS (SELECT 1 FROM "KomikChapter" e
                      WHERE e."id" = md5(b."latestChapterId"::text)
                        AND e."chapterId" <> b."latestChapterId"::text)
    ORDER BY b."latestChapterId"::text
    ON CONFLICT ("chapterId") DO NOTHING;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'migration 6 latestChapterId skipped: %', SQLERRM;
END $$;

-- --------------------- chapter rows from metadata JSON (chapters/genres[0])
DO $$ BEGIN
  IF to_regclass('"KomikChapter"') IS NULL OR to_regclass('"Komik"') IS NULL THEN RETURN; END IF;
  INSERT INTO "KomikChapter" ("id", "komikId", "chapterId", "images", "createdAt", "updatedAt")
  SELECT DISTINCT ON (c.slug) md5(c.slug), k."id", c.slug, NULL,
         CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  FROM "Komik" k
  CROSS JOIN LATERAL (
    SELECT DISTINCT elem ->> 'slug' AS slug
    FROM jsonb_array_elements(
           (CASE WHEN jsonb_typeof(k."chapters" -> 0 -> 'chapters') = 'array'
                 THEN k."chapters" -> 0 -> 'chapters' ELSE '[]'::jsonb END)
           || (CASE WHEN jsonb_typeof(k."genres" -> 0 -> 'chapters') = 'array'
                 THEN k."genres" -> 0 -> 'chapters' ELSE '[]'::jsonb END)) elem
    WHERE jsonb_typeof(elem) = 'object'
  ) c
  WHERE c.slug ~ '^[A-Za-z0-9._-]+$' AND length(c.slug) < 200
    AND NOT EXISTS (SELECT 1 FROM "KomikChapter" e
                    WHERE e."id" = md5(c.slug) AND e."chapterId" <> c.slug)
  ORDER BY c.slug
  ON CONFLICT ("chapterId") DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'migration 6 metadata chapters skipped: %', SQLERRM;
END $$;
