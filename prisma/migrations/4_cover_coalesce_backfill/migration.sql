-- Migration 3 picked ONE backup cover column; rows where that column was
-- NULL but another held the cover stayed coverless. Coalesce all of them.
DO $$
DECLARE cols text; expr text;
BEGIN
  IF to_regclass('"_backup_komik_cols"') IS NULL THEN RETURN; END IF;
  SELECT string_agg(format('NULLIF(b.%I, '''')', column_name), ', ' ORDER BY CASE column_name WHEN 'coverPortrait' THEN 0 WHEN 'coverImage' THEN 1 WHEN 'cover' THEN 2 WHEN 'thumbnail' THEN 3 ELSE 4 END)
    INTO cols FROM information_schema.columns
   WHERE table_name = '_backup_komik_cols'
     AND column_name IN ('coverPortrait','coverImage','cover','thumbnail','image','poster');
  IF cols IS NULL THEN RETURN; END IF;
  expr := 'COALESCE(' || cols || ')';
  EXECUTE format($q$
    UPDATE "Komik" k SET "chapters" = CASE
      WHEN jsonb_typeof(k."chapters") = 'array' AND jsonb_array_length(k."chapters") > 0
        THEN jsonb_set(k."chapters", '{0,cover}', to_jsonb(%s), true)
      ELSE jsonb_build_array(jsonb_build_object('cover', %s)) END
    FROM "_backup_komik_cols" b
    WHERE b."id" = k."id" AND %s IS NOT NULL
      AND COALESCE(k."chapters" -> 0 ->> 'cover', '') = ''
  $q$, expr, expr, expr);
END $$;
