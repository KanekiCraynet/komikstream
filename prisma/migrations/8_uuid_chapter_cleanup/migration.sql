-- UUID chapter cleanup 2026-12-12: 100 KomikChapter rows carry a UUID
-- chapterId (old scrape placeholder = manga UUID, not a Sanka slug;
-- canonical Sanka chapterId is `<source-slug>-chapter-<n>`). Their URLs
-- rendered an empty reader with 200. Reader route now 301s resolvable
-- UUIDs to the latest canonical chapter and 404s the rest; sync deletes
-- imageless placeholders per title. This migration does the same cleanup
-- once, data-preserving:
--   1. back up every UUID row to _backup_uuid_chapters,
--   2. remap History/Bookmark contentId UUID -> latest canonical chapter
--      of the same title (skipped when that would collide on the unique
--      key or no canonical chapter exists yet),
--   3. delete only imageless UUID rows. Image-bearing rows stay: their
--      chapter number is unknown, deleting could lose cached pages.
-- Fully defensive like migrations 5-7: each section exception-wrapped,
-- existence checks first, deploy never fails on a data-shape surprise.

-- ------------------------------------------------------------- backup
DO $$ BEGIN
  IF to_regclass('"KomikChapter"') IS NULL THEN RETURN; END IF;
  IF to_regclass('"_backup_uuid_chapters"') IS NULL THEN
    CREATE TABLE "_backup_uuid_chapters" AS
      SELECT * FROM "KomikChapter"
      WHERE "chapterId" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  ELSE
    INSERT INTO "_backup_uuid_chapters"
      SELECT c.* FROM "KomikChapter" c
      WHERE c."chapterId" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND NOT EXISTS (SELECT 1 FROM "_backup_uuid_chapters" b WHERE b."id" = c."id");
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'migration 8 backup skipped: %', SQLERRM;
END $$;

-- ------------------------------------------- remap History/Bookmark ids
DO $$
DECLARE tbl text;
BEGIN
  IF to_regclass('"KomikChapter"') IS NULL THEN RETURN; END IF;
  FOREACH tbl IN ARRAY ARRAY['History', 'Bookmark'] LOOP
    BEGIN
      IF to_regclass(format('%I', tbl)) IS NULL THEN CONTINUE; END IF;
      IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_name = tbl AND column_name = 'contentId') THEN CONTINUE; END IF;
      EXECUTE format($q$
        UPDATE %I h SET "contentId" = target."chapterId"
        FROM "KomikChapter" u
        JOIN LATERAL (
          SELECT c."chapterId" FROM "KomikChapter" c
          WHERE c."komikId" = u."komikId"
            AND c."chapterId" !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          ORDER BY CASE WHEN c."chapterId" ~ '-chapter-[0-9]'
                        THEN substring(c."chapterId" from '-chapter-([0-9]+(\.[0-9]+)?)')::numeric
                        ELSE 0 END DESC
          LIMIT 1
        ) target ON true
        WHERE h."contentId" = u."chapterId"
          AND u."chapterId" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          AND NOT EXISTS (SELECT 1 FROM %I o
                          WHERE o."userId" = h."userId"
                            AND o."contentId" = target."chapterId"
                            AND o."contentType" = h."contentType")
      $q$, tbl, tbl);
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'migration 8 remap % skipped: %', tbl, SQLERRM;
    END;
  END LOOP;
END $$;

-- --------------------------------------- delete imageless UUID placeholders
DO $$ BEGIN
  IF to_regclass('"KomikChapter"') IS NULL THEN RETURN; END IF;
  -- Only when the backup exists: never delete without the copy.
  IF to_regclass('"_backup_uuid_chapters"') IS NULL THEN RETURN; END IF;
  DELETE FROM "KomikChapter"
  WHERE "chapterId" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND ("images" IS NULL
         OR (jsonb_typeof("images"::jsonb) = 'array'
             AND jsonb_array_length("images"::jsonb) = 0));
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'migration 8 delete skipped: %', SQLERRM;
END $$;
