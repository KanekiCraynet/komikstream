-- Stale image refresh 2026-12-13: Sanka media URLs are signed and expire
-- (Lookism 638 died until manual resync). Record when chapter images were
-- fetched so the reader can refetch opportunistically after 7 days.
-- Backfill from updatedAt (best available proxy for fetch time) so only
-- genuinely old rows refetch on next view, not the whole catalog at once.
-- Defensive like migrations 5-8: existence checks + exception wrap.
DO $$ BEGIN
  IF to_regclass('"KomikChapter"') IS NULL THEN RETURN; END IF;
  ALTER TABLE "KomikChapter"
    ADD COLUMN IF NOT EXISTS "imagesFetchedAt" TIMESTAMP(3);
  UPDATE "KomikChapter"
     SET "imagesFetchedAt" = "updatedAt"
   WHERE "imagesFetchedAt" IS NULL
     AND "images" IS NOT NULL
     AND jsonb_typeof("images"::jsonb) = 'array'
     AND jsonb_array_length("images"::jsonb) > 0;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'migration 9 skipped: %', SQLERRM;
END $$;
