-- Backend audit 2026-12-12: home/catalog order by Komik.updatedAt, popular
-- groupBy on History/Bookmark contentId, chapter lists by komikId+createdAt.
-- Defensive: each index only when table+columns exist, exception-wrapped.
DO $$
DECLARE spec text[];
BEGIN
  FOREACH spec SLICE 1 IN ARRAY ARRAY[
    ['Komik_updatedAt_idx','Komik','updatedAt'],
    ['KomikChapter_komikId_createdAt_idx','KomikChapter','komikId,createdAt'],
    ['Bookmark_contentType_contentId_idx','Bookmark','contentType,contentId'],
    ['History_contentType_updatedAt_contentId_idx','History','contentType,updatedAt,contentId']
  ] LOOP
    BEGIN
      IF to_regclass(format('%I', spec[2])) IS NULL THEN CONTINUE; END IF;
      IF EXISTS (SELECT 1 FROM unnest(string_to_array(spec[3], ',')) AS col
                 WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns
                                   WHERE table_name = spec[2] AND column_name = col))
      THEN CONTINUE; END IF;
      EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (%s)',
        spec[1], spec[2],
        (SELECT string_agg(quote_ident(col), ', ')
         FROM unnest(string_to_array(spec[3], ',')) AS col));
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'migration 7 index % skipped: %', spec[1], SQLERRM;
    END;
  END LOOP;
END $$;
