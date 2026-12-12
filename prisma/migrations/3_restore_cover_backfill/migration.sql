-- Restore catalog covers dropped by migration 2.
-- Cover lives at chapters[0].cover (read by getCover); source is the
-- _backup_komik_cols table written by migration 2 (coverImage/coverPortrait).
-- Defensive: no-op when backup table/columns are absent. Idempotent:
-- rows that already have a cover are left untouched.
DO $$
DECLARE
  src text;
BEGIN
  IF to_regclass('"_backup_komik_cols"') IS NULL THEN
    RAISE NOTICE 'no _backup_komik_cols, skipping cover backfill';
    RETURN;
  END IF;

  SELECT column_name INTO src
  FROM information_schema.columns
  WHERE table_name = '_backup_komik_cols'
    AND column_name IN ('coverPortrait', 'coverImage', 'cover')
  ORDER BY CASE column_name WHEN 'coverPortrait' THEN 0 WHEN 'coverImage' THEN 1 ELSE 2 END
  LIMIT 1;

  IF src IS NULL THEN
    RAISE NOTICE 'no cover column in backup, skipping';
    RETURN;
  END IF;

  EXECUTE format($q$
    UPDATE "Komik" k
    SET "chapters" = CASE
      WHEN jsonb_typeof(k."chapters") = 'array' AND jsonb_array_length(k."chapters") > 0
        THEN jsonb_set(k."chapters", '{0,cover}', to_jsonb(b.%I), true)
      ELSE jsonb_build_array(jsonb_build_object('cover', b.%I))
    END
    FROM "_backup_komik_cols" b
    WHERE b."id" = k."id"
      AND b.%I IS NOT NULL AND b.%I <> ''
      AND COALESCE(k."chapters" -> 0 ->> 'cover', '') = ''
  $q$, src, src, src, src);
END $$;
