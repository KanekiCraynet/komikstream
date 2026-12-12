-- Migration 2 (rewritten 2026-12-12): data-preserving backfill version.
-- Original failed live (P3018: Bookmark unique is a CONSTRAINT, not a plain
-- index) and assumed an empty DB (NOT NULL adds without backfill, destructive
-- drops). This version is defensive/idempotent: every operation is guarded so
-- unknown live-shape variations do not fail it, data is backfilled before
-- NOT NULL, and dropped data is copied to _backup_* tables first.
-- NOTE: the failed attempt is recorded in _prisma_migrations; it must be
-- resolved (--rolled-back) before `prisma migrate deploy` will run this.

-- ---------------------------------------------------------------- enums
DO $$ BEGIN
  CREATE TYPE "Tier" AS ENUM ('free', 'premium');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "SubscriptionStatus" AS ENUM ('active', 'cancelled', 'expired', 'grace');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "PaymentProvider" AS ENUM ('ipaymu');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------- backups
-- Whole-table backups for tables the target schema drops.
DO $$ BEGIN
  IF to_regclass('"Anime"') IS NOT NULL AND to_regclass('"_backup_anime"') IS NULL THEN
    EXECUTE 'CREATE TABLE "_backup_anime" AS TABLE "Anime"';
  END IF;
  IF to_regclass('"SyncLog"') IS NOT NULL AND to_regclass('"_backup_synclog"') IS NULL THEN
    EXECUTE 'CREATE TABLE "_backup_synclog" AS TABLE "SyncLog"';
  END IF;
END $$;

-- Column backups: id + whichever soon-to-be-dropped columns actually exist.
DO $$
DECLARE cols text;
BEGIN
  IF to_regclass('"_backup_komik_cols"') IS NULL THEN
    SELECT string_agg(quote_ident(column_name), ', ' ORDER BY column_name) INTO cols
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Komik'
      AND column_name IN ('id','mangaId','alternativeTitle','artists','authors',
        'bookmarkCount','country','coverImage','coverPortrait','lastScraped',
        'latestChapterDate','latestChapterId','latestChapterNumber','rating',
        'releaseYear','sourceUrl','status','synopsis','type','viewCount');
    IF cols IS NOT NULL THEN
      EXECUTE format('CREATE TABLE "_backup_komik_cols" AS SELECT %s FROM "Komik"', cols);
    END IF;
  END IF;
  IF to_regclass('"_backup_user_cols"') IS NULL THEN
    SELECT string_agg(quote_ident(column_name), ', ' ORDER BY column_name) INTO cols
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'User'
      AND column_name IN ('id','name','imageUrl');
    IF cols IS NOT NULL AND cols LIKE '%name%' THEN
      EXECUTE format('CREATE TABLE "_backup_user_cols" AS SELECT %s FROM "User"', cols);
    END IF;
  END IF;
  IF to_regclass('"_backup_bookmark_cols"') IS NULL THEN
    SELECT string_agg(quote_ident(column_name), ', ' ORDER BY column_name) INTO cols
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Bookmark'
      AND column_name IN ('id','userId','type','itemId','title','thumbnail');
    IF cols IS NOT NULL AND cols LIKE '%itemId%' THEN
      EXECUTE format('CREATE TABLE "_backup_bookmark_cols" AS SELECT %s FROM "Bookmark"', cols);
    END IF;
  END IF;
  IF to_regclass('"_backup_history_cols"') IS NULL THEN
    SELECT string_agg(quote_ident(column_name), ', ' ORDER BY column_name) INTO cols
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'History'
      AND column_name IN ('id','userId','type','itemId','title','thumbnail','progress','progressTitle');
    IF cols IS NOT NULL AND cols LIKE '%itemId%' THEN
      EXECUTE format('CREATE TABLE "_backup_history_cols" AS SELECT %s FROM "History"', cols);
    END IF;
  END IF;
  IF to_regclass('"_backup_komikchapter_cols"') IS NULL AND to_regclass('"KomikChapter"') IS NOT NULL THEN
    SELECT string_agg(quote_ident(column_name), ', ' ORDER BY column_name) INTO cols
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'KomikChapter'
      AND column_name IN ('id','chapterId','mangaSlug','mangaTitle','chapterTitle',
        'prevChapter','nextChapter','lastScraped');
    IF cols IS NOT NULL AND cols LIKE '%mangaSlug%' THEN
      EXECUTE format('CREATE TABLE "_backup_komikchapter_cols" AS SELECT %s FROM "KomikChapter"', cols);
    END IF;
  END IF;
END $$;

-- ------------------------------------------------- add new columns (nullable)
ALTER TABLE "Komik"        ADD COLUMN IF NOT EXISTS "slug" TEXT;
ALTER TABLE "Bookmark"     ADD COLUMN IF NOT EXISTS "contentId" TEXT;
ALTER TABLE "Bookmark"     ADD COLUMN IF NOT EXISTS "contentType" TEXT DEFAULT 'komik';
ALTER TABLE "History"      ADD COLUMN IF NOT EXISTS "contentId" TEXT;
ALTER TABLE "History"      ADD COLUMN IF NOT EXISTS "contentType" TEXT DEFAULT 'komik';
ALTER TABLE "History"      ADD COLUMN IF NOT EXISTS "lastPage" INTEGER DEFAULT 0;
ALTER TABLE "User"         ADD COLUMN IF NOT EXISTS "tier" "Tier" DEFAULT 'free';
ALTER TABLE "User"         ADD COLUMN IF NOT EXISTS "preferences" JSONB;
ALTER TABLE "User"         ADD COLUMN IF NOT EXISTS "lastSeenAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "KomikChapter" ADD COLUMN IF NOT EXISTS "komikId" TEXT;
ALTER TABLE "KomikChapter" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "KomikChapter" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- ---------------------------------------------------------------- backfill
-- Komik.slug <- mangaId (unique in old schema); fallback to id.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema='public' AND table_name='Komik' AND column_name='mangaId') THEN
    UPDATE "Komik" SET "slug" = "mangaId" WHERE "slug" IS NULL AND "mangaId" IS NOT NULL;
  END IF;
END $$;
UPDATE "Komik" SET "slug" = "id" WHERE "slug" IS NULL OR "slug" = '';
-- De-duplicate slugs defensively (keep first, suffix the rest with id).
UPDATE "Komik" k SET "slug" = k."slug" || '-' || k."id"
WHERE EXISTS (SELECT 1 FROM "Komik" o
              WHERE o."slug" = k."slug" AND o."id" < k."id");

-- Bookmark/History.contentId <- itemId; contentType is always 'komik' in app.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema='public' AND table_name='Bookmark' AND column_name='itemId') THEN
    UPDATE "Bookmark" SET "contentId" = "itemId" WHERE "contentId" IS NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema='public' AND table_name='History' AND column_name='itemId') THEN
    UPDATE "History" SET "contentId" = "itemId" WHERE "contentId" IS NULL;
  END IF;
  -- History.lastPage <- numeric progress when parseable, else 0.
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema='public' AND table_name='History' AND column_name='progress') THEN
    UPDATE "History"
    SET "lastPage" = CASE WHEN "progress" ~ '^[0-9]+$' THEN "progress"::int ELSE 0 END
    WHERE "lastPage" IS NULL OR "lastPage" = 0;
  END IF;
END $$;
UPDATE "Bookmark" SET "contentType" = 'komik' WHERE "contentType" IS NULL;
UPDATE "History"  SET "contentType" = 'komik' WHERE "contentType" IS NULL;
UPDATE "History"  SET "lastPage" = 0 WHERE "lastPage" IS NULL;
-- Rows that still have no contentId cannot satisfy NOT NULL/unique: back them
-- up (already in _backup_*_cols) and remove only those.
DELETE FROM "Bookmark" WHERE "contentId" IS NULL;
DELETE FROM "History"  WHERE "contentId" IS NULL;
-- De-duplicate on the new unique key (mapping type->'komik' can collide):
-- Bookmark keep earliest, History keep most recently updated.
DELETE FROM "Bookmark" b USING "Bookmark" o
WHERE b."userId" = o."userId" AND b."contentId" = o."contentId"
  AND b."contentType" = o."contentType"
  AND (b."createdAt" > o."createdAt"
       OR (b."createdAt" = o."createdAt" AND b."id" > o."id"));
DELETE FROM "History" h USING "History" o
WHERE h."userId" = o."userId" AND h."contentId" = o."contentId"
  AND h."contentType" = o."contentType"
  AND (h."updatedAt" < o."updatedAt"
       OR (h."updatedAt" = o."updatedAt" AND h."id" > o."id"));

-- KomikChapter.komikId <- join mangaSlug to Komik.mangaId (or slug).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema='public' AND table_name='KomikChapter' AND column_name='mangaSlug') THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema='public' AND table_name='Komik' AND column_name='mangaId') THEN
      UPDATE "KomikChapter" c SET "komikId" = k."id"
      FROM "Komik" k
      WHERE c."komikId" IS NULL AND c."mangaSlug" = k."mangaId";
    END IF;
    UPDATE "KomikChapter" c SET "komikId" = k."id"
    FROM "Komik" k
    WHERE c."komikId" IS NULL AND c."mangaSlug" = k."slug";
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema='public' AND table_name='KomikChapter' AND column_name='lastScraped') THEN
    UPDATE "KomikChapter" SET "createdAt" = COALESCE("createdAt", "lastScraped"),
                              "updatedAt" = COALESCE("updatedAt", "lastScraped");
  END IF;
END $$;
UPDATE "KomikChapter" SET "createdAt" = COALESCE("createdAt", CURRENT_TIMESTAMP),
                          "updatedAt" = COALESCE("updatedAt", CURRENT_TIMESTAMP);
-- Orphan chapters that cannot be linked: full-row backup, then delete only those.
DO $$ BEGIN
  IF to_regclass('"_backup_komikchapter_orphans"') IS NULL THEN
    CREATE TABLE "_backup_komikchapter_orphans" AS
      SELECT * FROM "KomikChapter" WHERE "komikId" IS NULL;
  END IF;
END $$;
DELETE FROM "KomikChapter" WHERE "komikId" IS NULL;

-- User defaults for existing rows.
UPDATE "User" SET "tier" = 'free' WHERE "tier" IS NULL;
UPDATE "User" SET "lastSeenAt" = COALESCE("lastSeenAt", "updatedAt", CURRENT_TIMESTAMP);

-- ------------------------------------------- drop old constraints and indexes
-- Unique may exist as CONSTRAINT (live shape) or plain index: drop both ways.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT conname, conrelid::regclass AS tbl FROM pg_constraint
    WHERE conname IN ('Bookmark_userId_type_itemId_key','History_userId_type_itemId_key',
                      'Bookmark_userId_fkey','History_userId_fkey')
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', r.tbl, r.conname);
  END LOOP;
END $$;
DROP INDEX IF EXISTS "Bookmark_userId_idx";
DROP INDEX IF EXISTS "Bookmark_userId_type_itemId_key";
DROP INDEX IF EXISTS "History_userId_idx";
DROP INDEX IF EXISTS "History_userId_type_itemId_key";
DROP INDEX IF EXISTS "Komik_mangaId_key";
DROP INDEX IF EXISTS "Komik_mangaId_idx";
DROP INDEX IF EXISTS "Komik_title_idx";
DROP INDEX IF EXISTS "Komik_type_idx";
DROP INDEX IF EXISTS "Komik_createdAt_idx";
DROP INDEX IF EXISTS "Komik_lastScraped_idx";
DROP INDEX IF EXISTS "KomikChapter_chapterId_idx";
DROP INDEX IF EXISTS "KomikChapter_lastScraped_idx";

-- ------------------------------------------------------------ drop old columns
ALTER TABLE "Bookmark" DROP COLUMN IF EXISTS "itemId";
ALTER TABLE "Bookmark" DROP COLUMN IF EXISTS "thumbnail";
ALTER TABLE "Bookmark" DROP COLUMN IF EXISTS "title";
ALTER TABLE "Bookmark" DROP COLUMN IF EXISTS "type";
ALTER TABLE "History" DROP COLUMN IF EXISTS "itemId";
ALTER TABLE "History" DROP COLUMN IF EXISTS "progress";
ALTER TABLE "History" DROP COLUMN IF EXISTS "progressTitle";
ALTER TABLE "History" DROP COLUMN IF EXISTS "thumbnail";
ALTER TABLE "History" DROP COLUMN IF EXISTS "title";
ALTER TABLE "History" DROP COLUMN IF EXISTS "type";
ALTER TABLE "User" DROP COLUMN IF EXISTS "imageUrl";
ALTER TABLE "User" DROP COLUMN IF EXISTS "name";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "alternativeTitle";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "artists";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "authors";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "bookmarkCount";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "country";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "coverImage";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "coverPortrait";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "lastScraped";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "latestChapterDate";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "latestChapterId";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "latestChapterNumber";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "mangaId";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "rating";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "releaseYear";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "sourceUrl";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "status";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "synopsis";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "type";
ALTER TABLE "Komik" DROP COLUMN IF EXISTS "viewCount";
ALTER TABLE "KomikChapter" DROP COLUMN IF EXISTS "chapterTitle";
ALTER TABLE "KomikChapter" DROP COLUMN IF EXISTS "lastScraped";
ALTER TABLE "KomikChapter" DROP COLUMN IF EXISTS "mangaSlug";
ALTER TABLE "KomikChapter" DROP COLUMN IF EXISTS "mangaTitle";
ALTER TABLE "KomikChapter" DROP COLUMN IF EXISTS "nextChapter";
ALTER TABLE "KomikChapter" DROP COLUMN IF EXISTS "prevChapter";

-- Tables dropped by target schema (backed up above).
DROP TABLE IF EXISTS "Anime";
DROP TABLE IF EXISTS "SyncLog";

-- ------------------------------------------------------------- new tables
CREATE TABLE IF NOT EXISTS "Subscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'active',
    "provider" "PaymentProvider" NOT NULL,
    "externalId" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3),
    "graceUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "PushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- ---------------------------------------------- NOT NULL, defaults, id defaults
ALTER TABLE "Komik"        ALTER COLUMN "slug" SET NOT NULL;
ALTER TABLE "Bookmark"     ALTER COLUMN "contentId" SET NOT NULL;
ALTER TABLE "Bookmark"     ALTER COLUMN "contentType" SET NOT NULL;
ALTER TABLE "Bookmark"     ALTER COLUMN "contentType" SET DEFAULT 'komik';
ALTER TABLE "History"      ALTER COLUMN "contentId" SET NOT NULL;
ALTER TABLE "History"      ALTER COLUMN "contentType" SET NOT NULL;
ALTER TABLE "History"      ALTER COLUMN "contentType" SET DEFAULT 'komik';
ALTER TABLE "History"      ALTER COLUMN "lastPage" SET NOT NULL;
ALTER TABLE "History"      ALTER COLUMN "lastPage" SET DEFAULT 0;
ALTER TABLE "User"         ALTER COLUMN "tier" SET NOT NULL;
ALTER TABLE "User"         ALTER COLUMN "tier" SET DEFAULT 'free';
ALTER TABLE "User"         ALTER COLUMN "lastSeenAt" SET NOT NULL;
ALTER TABLE "User"         ALTER COLUMN "lastSeenAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "KomikChapter" ALTER COLUMN "komikId" SET NOT NULL;
ALTER TABLE "KomikChapter" ALTER COLUMN "createdAt" SET NOT NULL;
ALTER TABLE "KomikChapter" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "KomikChapter" ALTER COLUMN "updatedAt" SET NOT NULL;
ALTER TABLE "KomikChapter" ALTER COLUMN "images" DROP NOT NULL;
-- Prisma cuid() is client-side: target schema has no DB default on id.
ALTER TABLE "Bookmark"     ALTER COLUMN "id" DROP DEFAULT;
ALTER TABLE "History"      ALTER COLUMN "id" DROP DEFAULT;
ALTER TABLE "User"         ALTER COLUMN "id" DROP DEFAULT;
ALTER TABLE "Komik"        ALTER COLUMN "id" DROP DEFAULT;
ALTER TABLE "KomikChapter" ALTER COLUMN "id" DROP DEFAULT;

-- ---------------------------------------------------------------- indexes
CREATE UNIQUE INDEX IF NOT EXISTS "Subscription_externalId_key" ON "Subscription"("externalId");
CREATE INDEX IF NOT EXISTS "Subscription_userId_status_idx" ON "Subscription"("userId", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");
CREATE INDEX IF NOT EXISTS "PushSubscription_userId_idx" ON "PushSubscription"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "Bookmark_userId_contentId_contentType_key" ON "Bookmark"("userId", "contentId", "contentType");
CREATE INDEX IF NOT EXISTS "History_userId_updatedAt_idx" ON "History"("userId", "updatedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "History_userId_contentId_contentType_key" ON "History"("userId", "contentId", "contentType");
CREATE UNIQUE INDEX IF NOT EXISTS "Komik_slug_key" ON "Komik"("slug");
CREATE INDEX IF NOT EXISTS "KomikChapter_komikId_idx" ON "KomikChapter"("komikId");
-- KomikChapter.chapterId unique comes from migration 1; ensure it exists.
CREATE UNIQUE INDEX IF NOT EXISTS "KomikChapter_chapterId_key" ON "KomikChapter"("chapterId");

-- ---------------------------------------------------------------- foreign keys
DO $$
DECLARE fk record;
BEGIN
  FOR fk IN SELECT * FROM (VALUES
    ('Subscription','Subscription_userId_fkey','userId','User'),
    ('PushSubscription','PushSubscription_userId_fkey','userId','User'),
    ('KomikChapter','KomikChapter_komikId_fkey','komikId','Komik'),
    ('Bookmark','Bookmark_userId_fkey','userId','User'),
    ('History','History_userId_fkey','userId','User')
  ) AS t(tbl, con, col, ref)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = fk.con) THEN
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I("id") ON DELETE CASCADE ON UPDATE CASCADE',
        fk.tbl, fk.con, fk.col, fk.ref);
    END IF;
  END LOOP;
END $$;
