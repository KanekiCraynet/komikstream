-- Detail/hero showed no synopsis/genre/rating: migration 2 dropped the
-- synopsis/rating/status/type/authors/artists columns into
-- _backup_komik_cols, but only covers were ever backfilled (migrations 3-4).
-- Copy them into chapters[0] metadata JSON, filling only missing/empty keys.
-- Defensive: dynamic column list, no-op when backup table/columns absent.
DO $$
DECLARE pairs text;
BEGIN
  IF to_regclass('"_backup_komik_cols"') IS NULL THEN RETURN; END IF;
  SELECT string_agg(
           format('%L, NULLIF(b.%I::text, '''')', target, column_name), ', ')
    INTO pairs
    FROM (VALUES
      ('synopsis','synopsis'), ('rating','rating'), ('status','status'),
      ('type','type'), ('author','authors'), ('artist','artists'),
      ('otherTitle','alternativeTitle'), ('release','releaseYear'),
      ('reader','viewCount')
    ) AS m(column_name, target)
    JOIN information_schema.columns c
      ON c.table_name = '_backup_komik_cols' AND c.column_name = m.column_name;
  IF pairs IS NULL THEN RETURN; END IF;
  EXECUTE format($q$
    UPDATE "Komik" k SET "chapters" = CASE
      WHEN jsonb_typeof(k."chapters") = 'array' AND jsonb_array_length(k."chapters") > 0
        THEN jsonb_set(k."chapters", '{0}',
               jsonb_strip_nulls(jsonb_build_object(%s))
               || COALESCE((SELECT jsonb_object_agg(key, value)
                              FROM jsonb_each(k."chapters" -> 0)
                             WHERE value <> '""'::jsonb AND value <> 'null'::jsonb),
                           '{}'::jsonb), true)
      ELSE jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(%s))) END
    FROM "_backup_komik_cols" b
    WHERE b."id" = k."id"
  $q$, pairs, pairs);
END $$;
